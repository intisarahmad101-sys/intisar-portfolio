"use client";
import { useState } from "react";
import { api, session, type User } from "@/lib/api";

type Mode = "login" | "register";

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [form, setForm] = useState({ email: "", password: "", full_name: "", phone: "" });
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError("");
    try {
      const res = mode === "login"
        ? await api<{ access_token: string; user: User }>("/auth/login", {
            method: "POST", body: new URLSearchParams({ username: form.email, password: form.password }) })
        : await api<{ access_token: string; user: User }>("/auth/register", { method: "POST", body: JSON.stringify(form) });
      session.save(res.access_token, res.user);
      const next = new URLSearchParams(location.search).get("next");
      location.href = next ?? (res.user.role === "admin" ? "/admin" : "/my");
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <form className="panel" onSubmit={submit} style={{ maxWidth: 420, margin: "0 auto" }}>
      <h1>{mode === "login" ? "Log in" : "Create an account"}</h1>
      {mode === "register" && (
        <>
          <label htmlFor="name">Full name</label>
          <input id="name" required minLength={2} value={form.full_name} onChange={set("full_name")} />
          <label htmlFor="phone">Mobile number</label>
          <input id="phone" required placeholder="+971 50 555 0123" value={form.phone} onChange={set("phone")} />
        </>
      )}
      <label htmlFor="email">Email</label>
      <input id="email" type="email" required autoComplete="email" value={form.email} onChange={set("email")} />
      <label htmlFor="password">Password</label>
      <input id="password" type="password" required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"}
             value={form.password} onChange={set("password")} />
      {error && <p className="error" role="alert">{error}</p>}
      <p><button className="primary" type="submit">{mode === "login" ? "Log in" : "Create account"}</button></p>
      <button type="button" className="link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
        {mode === "login" ? "New patient? Create an account" : "Already registered? Log in"}
      </button>
    </form>
  );
}
