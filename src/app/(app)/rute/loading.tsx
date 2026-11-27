// Skeleton shimmer selama rute dimuat.
export default function RuteLoading() {
  return (
    <section className="page" aria-busy="true" aria-label="Memuat rute">
      <div className="skel h-[110px] rounded-xl" />
      <div className="mt-5 grid gap-[10px]">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="grid grid-cols-[40px_1fr] gap-3">
            <div className="skel mt-[14px] size-10 rounded-pill" />
            <div className="skel h-[104px] rounded-xl" />
          </div>
        ))}
      </div>
    </section>
  )
}
