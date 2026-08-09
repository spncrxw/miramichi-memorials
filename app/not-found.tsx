import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="display text-3xl italic">This notice could not be found.</p>
      <p className="pt-4 text-[var(--ink-soft)]">
        It may have been removed at the family&rsquo;s request.
      </p>
      <Link href="/" className="eyebrow mt-8 inline-block underline">
        ← All notices
      </Link>
    </div>
  );
}
