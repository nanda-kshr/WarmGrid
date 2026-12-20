export function LoadingBar({
  label = 'Loading...',
  fullScreen = false,
}: {
  label?: string;
  fullScreen?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`${
        fullScreen ? 'min-h-screen' : 'min-h-[60vh]'
      } w-full bg-[#FAF6EE] flex flex-col items-center justify-center px-6`}
    >
      <div className="w-full max-w-xs space-y-3 text-center">
        <div className="h-1.5 w-full rounded-full bg-[#E7DFCF] overflow-hidden">
          <div className="h-full rounded-full bg-[#0F766E] wr-loading-bar-fill" />
        </div>
        <p className="text-[15px] font-semibold text-[#7A7164]">{label}</p>
      </div>
    </div>
  );
}
