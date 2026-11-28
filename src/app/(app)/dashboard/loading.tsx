// Skeleton shimmer selama data dashboard dimuat.
export default function DashboardLoading() {
  return (
    <section className="page" aria-busy="true" aria-label="Memuat dashboard">
      <div className="skel h-4 w-48" />
      <div className="skel mt-3 h-11 w-[min(640px,100%)]" />
      <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skel h-[124px] rounded-xl" />
        ))}
      </div>
      <div className="mt-7 grid gap-7 min-[900px]:grid-cols-2">
        <div className="skel h-[220px] rounded-xl" />
        <div className="skel h-[220px] rounded-xl" />
      </div>
      <div className="skel mt-7 h-[260px] rounded-xl" />
    </section>
  )
}
