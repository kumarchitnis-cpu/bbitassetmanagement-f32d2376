import { createFileRoute } from "@tanstack/react-router";
import App from "@/App";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "bigbasket IT Operations — Asset Management" },
      {
        name: "description",
        content:
          "Internal IT asset management workspace for bigbasket: asset register and lifecycle, employee equipment requests, inventory, warranties, write-offs, procurement, invoices, notifications, and service desk.",
      },
      { property: "og:title", content: "bigbasket IT Operations — Asset Management" },
      {
        property: "og:description",
        content:
          "Control procurement, inventory, service, and spend from one trusted operational record.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return <App />;
}
