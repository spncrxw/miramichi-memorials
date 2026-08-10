import Image from "next/image";
import { initials } from "@/lib/format";

export function Portrait({
  name,
  imageUrl,
  sizes,
  priority = false,
}: {
  name: string;
  imageUrl: string | null;
  sizes: string;
  priority?: boolean;
}) {
  if (!imageUrl) {
    return (
      <div
        aria-hidden="true"
        className="flex h-full w-full items-center justify-center bg-[var(--water)]"
      >
        <span className="display text-4xl italic text-[var(--river)] opacity-70">
          {initials(name)}
        </span>
      </div>
    );
  }
  return (
    <Image
      src={imageUrl}
      alt={`Portrait of ${name}`}
      fill
      sizes={sizes}
      priority={priority}
      className="object-cover object-top"
    />
  );
}
