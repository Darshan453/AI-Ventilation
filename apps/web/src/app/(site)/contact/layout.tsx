import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact",
  description: "Send one drawing page and the questions you need answered.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
