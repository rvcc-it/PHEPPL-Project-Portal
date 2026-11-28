import { redirect } from "next/navigation";

// Projects are no longer created by hand: Marketing & Tender is the single entry point.
export default function NewProjectPage() {
  redirect("/marketing");
}
