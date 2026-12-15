import "server-only";
import { notFound } from "next/navigation";

// The legacy passcode administrator is outside the pilot roles and cannot bypass account access.
export { adminMode } from "@/core/admin-key";
export async function isAdmin(): Promise<boolean> { return false; }
export async function adminPage(): Promise<void> { notFound(); }
export async function requireAdmin(): Promise<void> { notFound(); }
export async function adminOpened(_id: string): Promise<boolean> { return false; }
export function canGrantOpen(_env: Record<string, string | undefined> = process.env): boolean { return false; }
export async function grantOpen(_id: string): Promise<void> { notFound(); }
