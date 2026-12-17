# WarmGrid CI/CD Pipeline

WarmGrid uses **GitHub Actions** (zero cost on public repos) + **AWS OIDC** (no long-lived IAM secret keys) deploying strictly to AWS `ap-southeast-2`.

## Workflows

1. **[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)** *(Runs on every PR & push to `main`)*
   - **Backend job:** Python 3.12 → `pytest tests/backend -v` (`moto` DynamoDB transactions, solver, API) → `sam validate` → `sam build`.
   - **Frontend job:** Node 22 → `npm ci` → `npm test` (Vitest) → `npm run build` (`tsc -b && vite build`).

2. **[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)** *(Runs on manual dispatch, or automatically on push to `main` once `ENABLE_AWS_DEPLOY=true`)*
   - Gates on `ci.yml` passing first.
   - Assumes IAM Role via GitHub OIDC (`secrets.AWS_DEPLOY_ROLE_ARN`).
   - Runs `sam build && sam deploy` (`warmgrid-prod` in `ap-southeast-2`).
   - Queries CloudFormation outputs (`ApiEndpoint`, `LocationMapName`, `LocationAPIKeyName`, `FrontendBucketName`, `FrontendUrl`), retrieves the Amazon Location key via `aws location describe-key`, builds `frontend/dist`, and syncs to private S3 served over HTTPS by API Gateway.

## One-Time AWS OIDC Setup (In AWS Console or CLI)
1. **IAM → Identity Providers → Add provider → OpenID Connect:**
   - Provider URL: `https://token.actions.githubusercontent.com`
   - Audience: `sts.amazonaws.com`
2. **IAM Role (`WarmGridGitHubDeployRole`):**
   - Trust policy scoped to `repo:nanda-kshr/WarmGrid:*`
   - Attach permissions needed for SAM/CloudFormation deploy (`CloudFormation`, `Lambda`, `DynamoDB`, `APIGateway`, `EventBridge Scheduler`, `IAM`, `S3`, `CloudFront`, `Location`, `CloudWatch Logs`).
3. **GitHub Repo Settings → Secrets & Variables → Actions:**
   - Add Secret: `AWS_DEPLOY_ROLE_ARN` = ARN of `WarmGridGitHubDeployRole`
   - Add Variable: `ENABLE_AWS_DEPLOY` = `true`
