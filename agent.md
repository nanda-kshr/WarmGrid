# WinterRescue — Engineering & Agent Guide

## Project Overview
WinterRescue is an NGO cold-wave rescue-coordination console (Delhi NCR scenario) built on AWS serverless architecture.
Core principle: **REPORT != CASE != ASSIGNMENT != OUTCOME**.

## Stack
- **Backend**: Python 3.12 (`arm64`) on AWS Lambda, Amazon API Gateway HTTP API, Amazon DynamoDB (single-table `WinterRescueTable`), Amazon S3 (presigned photo uploads), Amazon Translate (with deterministic Hindi rescue-glossary fallback when SCP denies `translate:TranslateText`), Amazon EventBridge Scheduler.
- **IaC**: AWS SAM (`template.yaml`), stack name `winterrescue-dev` in region `ap-southeast-2`.
- **Frontend**: React 18 + Vite + TypeScript + Tailwind CSS + Leaflet (OpenStreetMap tiles), Noto Sans & Noto Sans Devanagari, hosted on AWS Amplify Hosting.
- **Local Dev**: Python local HTTP runner (`backend/local_server.py`) backed by in-memory/JSON store or DynamoDB, plus Vite dev server (`npm run dev`).

## Test Frameworks & Commands
- **Backend unit tests**: `python3.12 -m unittest discover -s backend/tests -v`
- **Frontend unit/component tests**: `cd frontend && npm test -- --run`
- **Frontend build check**: `cd frontend && npm run build`
- **SAM validate/build**: `sam validate && sam build`

## Architecture & Constraints
- **Region**: `ap-southeast-2` (org SCP blocks `ap-south-1`, `translate:TranslateText`, and `aws:transform/Serverless-2016-09-09` in account `936447319169`; `template.yaml` uses plain CloudFormation resources deployed with `--role-arn arn:aws:iam::936447319169:role/WinterRescueCfnDeployRole`).
- **Live AWS Resources (`winterrescue-dev`)**:
  - API Gateway HTTP API: `https://cil6dwgl9l.execute-api.ap-southeast-2.amazonaws.com`
  - Amplify Hosting (`d12na5xrfcozyl`): `https://main.d12na5xrfcozyl.amplifyapp.com`
  - DynamoDB Table: `winterrescue-dev`
  - S3 Photo Bucket: `winterrescue-dev-photobucket-yoz2obkiqaa0`
- **DynamoDB Single Table**: `PK` / `SK` + `GSI1PK` / `GSI1SK` (status + priority sorting).
- **Optimistic Locking**: Case/report transitions validate `version` and append immutable `EVENT#...` items.
- **Idempotency**: `POST /reports` honors `Idempotency-Key` header via `IDEM#<key>` record.
- **Privacy**: Reporter phone visible to coordinator; exposed to volunteer only when assignment is `ASSIGNED`/`EN_ROUTE`/`ON_SCENE`/`RESCUED`/`TRANSPORTING`/`HANDED_OVER`; public map rounds coordinates to ~300m grid (`round(lat, 3)`).
- **Simulated Data**: All seeded/scenario records carry `simulated: true` and UI footer marks simulated data clearly.
- **No emojis in backend Python code/comments** (per `aws-sdk-python-usage` skill rule); priority badges use SVG icon + label + color.
