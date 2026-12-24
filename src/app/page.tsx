"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import TaskApp from "./components/TaskApp";
import { TaskProvider } from "./context/TaskContext";
import { useAuth } from "../features/auth/useAuth";

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--surface-page)] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="q-meta">Cargando...</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <main>
      <TaskProvider>
        <TaskApp />
      </TaskProvider>
    </main>
  );
}
