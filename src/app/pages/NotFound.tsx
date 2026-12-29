import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";
import { useStudioLight } from '../hooks/useStudioLight';

export function NotFound() {
  useStudioLight();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-white px-6 text-[#262626]">
      <div className="max-w-sm text-center">
        <p className="text-[10px] uppercase tracking-[0.14em] text-[#8a8a8a]">404</p>
        <h1 className="mt-2 text-[17px] font-medium">This page isn't here</h1>
        <p className="mt-1.5 text-[13px] text-[#737373]">The link may be old, or the page has moved.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/dashboard" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-neutral-900 px-4 text-[13px] hover:bg-black" style={{ color: "#fff" }}>
            <ArrowLeft className="size-3.5" aria-hidden="true" />Go to dashboard
          </Link>
          <Link to="/" className="inline-flex h-9 items-center rounded-md px-4 text-[13px] text-[#525252] hover:bg-[#f5f5f4]">Home</Link>
        </div>
      </div>
    </main>
  );
}
