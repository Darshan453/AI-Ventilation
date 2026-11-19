export default function PageIntro({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow: string;
  title: string;
  lede: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="panel relative overflow-hidden px-6 py-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_240px_at_85%_0%,rgba(53,201,216,0.08),transparent_65%)]" />
      <div className="relative max-w-2xl">
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="mt-3 text-[30px] font-semibold leading-[1.15] tracking-tight">{title}</h1>
        <p className="lede mt-3">{lede}</p>
        {children ? <div className="mt-5 flex flex-wrap items-center gap-2">{children}</div> : null}
      </div>
    </div>
  );
}
