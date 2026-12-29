import * as HomePageModule from "@/components/HomePage";

export default function Page() {
  const HomePage =
    (HomePageModule as any).default ?? (HomePageModule as any).HomePage;

  if (!HomePage) {
    return (
      <div style={{ color: "white", padding: 40, fontFamily: "monospace" }}>
        HomePage export not found. Available exports:{" "}
        {Object.keys(HomePageModule).join(", ")}
      </div>
    );
  }

  return <HomePage />;
}