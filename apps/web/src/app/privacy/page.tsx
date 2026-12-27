import type { ReactNode } from "react";

import { Panel, TextLink } from "@/components/ui";

// The privacy policy (#1362; MUST-20): static, so it needs no sign-in and no JavaScript, and Google
// can read it. Each claim describes what the code does: ADR-0007, section 4 ("Account linking") and
// section 5 (the tables and "The playtest metrics"). A change to what is stored changes this page
// and its date.

export const metadata = {
	title: "Privacy policy | Sunny Pastures",
	description: "What Sunny Pastures stores about you and your farm, and why.",
};

const issuesUrl = "https://github.com/sssoto17/sunny-pastures/issues";

export default function Privacy() {
	return (
		<main className="mx-auto max-w-2xl px-4 py-6">
			<Panel label="Privacy policy">
				<h1 className="text-2xl">Privacy policy</h1>
				<p>
					Sunny Pastures is a farm and bakery game for the browser. It is a student project: a
					bachelor project in EK PBA Webudvikling. This page says what the game stores and why.
				</p>
				<p className="text-sm text-muted">
					Last changed: <time dateTime="2026-12-21">21 December 2026</time>
				</p>

				<Section title="Playing without Google">
					<p>
						The game signs you in with an anonymous account, with no email address or password. The
						server stores your farm under that account: the actions you take, when you took them,
						how the farm stands, and the display name you pick.
					</p>
					<p>
						The sign-in is kept in this browser&apos;s storage, beside a few notes such as which
						hints you have seen. So only this browser can open the farm. If you clear its data, the
						farm can&apos;t be opened again.
					</p>
				</Section>

				<Section title="Linking Google (optional)">
					<p>
						If you link a Google account, Google sends the game your basic profile, which is stored
						with your account: your email address, your name, your Google account&apos;s id and the
						address of your profile picture.
					</p>
					<p>
						It is used only to let you open the same farm in another browser, and to show you which
						email address the farm is saved to. Nothing else is read from your Google account.
						Nothing is sold, or shared with anyone beyond the two services below that run the game.
					</p>
				</Section>

				<Section title="Where it is stored">
					<p>
						Supabase holds the database and handles the sign-in. Vercel runs the app. Your browser
						connects to both, so both receive your IP address. Supabase also stores the IP address
						and browser type of each sign-in.
					</p>
				</Section>

				<Section title="Playtest measurements">
					<p>For the bachelor project, the game can record:</p>
					<ul className="grid list-disc gap-1 pl-5">
						<li>how long the server took to answer each request, with nothing about who asked;</li>
						<li>how often the game in your browser and the server disagreed about your farm;</li>
						<li>how long your farm took to reach each Level and building upgrade.</li>
					</ul>
					<p>
						The last two are stored with your farm&apos;s id, never your name or email address. They
						are kept until the project has been graded, then deleted.
					</p>
				</Section>

				<Section title="Deleting your data">
					<p>
						To have your farm, your Google link or both deleted, or to ask a question, open an issue
						in the project&apos;s <TextLink href={issuesUrl}>GitHub issues</TextLink>. Give your
						farm&apos;s display name and roughly when you started playing, so it can be found.
						Issues are public, so leave out your email address. Ask there too if you want your
						farm&apos;s playtest measurements deleted early.
					</p>
					<p>
						Signing out, or opening another farm in this browser, doesn&apos;t delete a farm from
						the server.
					</p>
				</Section>

				<p>
					<TextLink href="/">Back to the farm</TextLink>
				</p>
			</Panel>
		</main>
	);
}

interface SectionProps {
	readonly title: string;
	readonly children: ReactNode;
}

function Section({ title, children }: SectionProps) {
	return (
		<section className="grid gap-2 pt-3">
			<h2 className="text-lg">{title}</h2>
			{children}
		</section>
	);
}
