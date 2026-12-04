import "./globals.css";

import { Fredoka, Nunito } from "next/font/google";
import type { ReactNode } from "react";

// Fredoka for headings, Nunito for body (ADR-0010, "Settled direction"; #610). next/font
// self-hosts them at build time and exposes each as a CSS variable that globals.css reads.
const fredoka = Fredoka({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-fredoka" });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito" });

export const metadata = {
	title: "Sunny Pastures",
	description: "A cosy farm and bakery idle game.",
};

interface RootLayoutProps {
	children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
	return (
		<html lang="en" className={`${fredoka.variable} ${nunito.variable}`}>
			<body>{children}</body>
		</html>
	);
}
