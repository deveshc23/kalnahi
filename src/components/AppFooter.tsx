import { Logo } from "@/components/brand/Logo";

/** What each Sarvam product does here. Listed only if a route really calls it. */
const BUILT_ON = [
  ["Sarvam 105B", "splits your note into tasks, writes the messages and does the talking"],
  ["Sarvam Prism", "scores every line of a call before KalNahi answers"],
  ["Document AI", "reads bills, notices and photos"],
  ["Dictate", "turns your voice note into clean text"],
  ["Saaras v4", "writes down what the other side says on a call"],
  ["Bulbul v4", "speaks the recaps and the replies"],
  ["Mayura", "translates both ways when the two sides of a call speak different languages"],
  ["Token Factory", "gives your bill a second opinion from a different model"],
] as const;

export function AppFooter() {
  return (
    <footer className="on-plate mt-20 bg-plate text-plate-ink">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[5fr_7fr]">
        <div>
          <Logo className="h-9" />
          <p className="mt-6 text-3xl font-extrabold" lang="hi-Latn">
            Kal nahi.
            <br />
            OTP bhi nahi.
          </p>
          <p className="mt-3 text-plate-ink-2">Not tomorrow. And not your OTP either.</p>
        </div>
        <div>
          <h2 className="text-lg">Built on Sarvam AI</h2>
          <dl className="mt-3">
            {BUILT_ON.map(([name, role]) => (
              <div key={name} className="grid gap-x-6 border-t border-plate-2 py-2.5 sm:grid-cols-[9rem_1fr]">
                <dt className="font-semibold">{name}</dt>
                <dd className="text-plate-ink-2">{role}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </footer>
  );
}
