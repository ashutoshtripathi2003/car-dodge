import NewsEdit from "../[id]/page";

export const metadata = { title: "New update" };

export default function NewUpdate() {
  return <NewsEdit params={Promise.resolve({ id: "new" })} />;
}
