import type { Metadata } from "next";
import Nav from "./nav";
import "./globals.css";

export const metadata: Metadata = { title: "Harbour Clinic · Book an appointment", description: "Online booking for a sample clinic" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <strong>Harbour Clinic</strong>
          <Nav />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
