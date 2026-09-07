import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Iter" },
    { name: "description", content: "Find your way through music." },
  ];
}

export default function Home() {
  return (
    <main className="mx-auto flex min-h-svh max-w-3xl items-center px-6 py-16">
      <section className="space-y-6">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Practice foundation
        </p>
        <div className="space-y-3">
          <h1 className="text-5xl font-semibold tracking-tight sm:text-6xl">Iter</h1>
          <p className="max-w-xl text-lg leading-8 text-muted-foreground">Find your way through music.</p>
        </div>
        <p className="text-sm text-muted-foreground">V1 practice workflow coming next.</p>
      </section>
    </main>
  );
}
