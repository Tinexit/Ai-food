"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="narrow card stack">
      <h2>We couldn’t load this page.</h2>
      <p role="alert">Check your connection and try again.</p>
      <button className="btn" onClick={reset}>
        Retry
      </button>
      <Link href="/">Go home</Link>
    </section>
  );
}
