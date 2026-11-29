"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { session, type User } from "@/lib/api";

export default function Nav() {
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => setUser(session.user()), []);
  return (
    <nav>
      <Link href="/">Book</Link>
      {user && <Link href="/my">My appointments</Link>}
      {user?.role === "admin" && <Link href="/admin">Dashboard</Link>}
      {user ? (
        <button className="link" onClick={() => { session.clear(); location.href = "/"; }}>Log out</button>
      ) : (
        <Link href="/login">Log in</Link>
      )}
    </nav>
  );
}
