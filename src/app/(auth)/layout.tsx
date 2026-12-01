import Link from "next/link"
import Image from "next/image"

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left — Editorial Photo Brand Panel */}
      <div className="hidden lg:flex flex-col relative overflow-hidden bg-neutral-950">
        <Image
          src="/images/naira-payout.png"
          alt="Counting Naira notes"
          fill
          priority
          sizes="50vw"
          className="object-cover object-center opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/75" />

        <div className="relative z-10 flex flex-col h-full p-12 text-white">
          <Link href="/" className="flex items-center gap-2.5 w-fit">
            <Image src="/logo.png" alt="BountyTask" width={36} height={36} className="rounded-xl" />
            <span className="text-xl font-bold tracking-tight">BountyTask</span>
          </Link>

          <div className="mt-auto space-y-6 max-w-md">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/70 mb-2">
                BountyTask · Nigeria
              </p>
              <h1 className="text-4xl font-bold leading-[1.1] tracking-[-0.03em]">
                Complete simple tasks. Withdraw real Naira.
              </h1>
              <p className="text-white/80 text-base mt-3 leading-relaxed">
                Earn from verified social tasks, videos, daily skill games, and local news — paid directly to any Nigerian bank account.
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-4 pt-5 border-t border-white/20">
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-white/60">Welcome bonus</dt>
                <dd className="text-base font-semibold tabular-nums mt-0.5">₦50</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-white/60">Min. withdrawal</dt>
                <dd className="text-base font-semibold tabular-nums mt-0.5">₦3,000</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-white/60">Bank verification</dt>
                <dd className="text-base font-semibold mt-0.5">Paystack</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-white/60">Payout window</dt>
                <dd className="text-base font-semibold tabular-nums mt-0.5">24 – 48h</dd>
              </div>
            </dl>
          </div>

          <p className="text-white/45 text-xs mt-10">
            &copy; {new Date().getFullYear()} BountyTask. All rights reserved.
          </p>
        </div>
      </div>

      {/* Right — Form Panel */}
      <div className="flex flex-col items-center justify-center p-6 lg:p-12 bg-background">
        <div className="w-full max-w-md">
          {/* Mobile header + compact visual strip */}
          <div className="lg:hidden mb-6 space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <Image src="/logo.png" alt="BountyTask" width={34} height={34} className="rounded-xl" />
              <span className="text-lg font-bold tracking-tight">BountyTask</span>
            </Link>
            <div className="relative h-32 w-full rounded-xl overflow-hidden border border-border">
              <Image
                src="/images/naira-payout.png"
                alt="Earn Naira on BountyTask"
                fill
                priority
                sizes="100vw"
                className="object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent flex items-end p-3.5">
                <p className="text-xs font-medium text-white/95">
                  Earn real Naira · Direct Nigerian bank payouts
                </p>
              </div>
            </div>
          </div>

          {children}
        </div>
      </div>
    </div>
  )
}
