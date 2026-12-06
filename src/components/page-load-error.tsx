import { useRouter } from "@tanstack/react-router";

export function PageLoadError() {
  const router = useRouter();
  return (
    <div role="alert">
      <p>Ward OS could not load this page.</p>
      <button type="button" onClick={() => void router.invalidate()}>Try again</button>
    </div>
  );
}
