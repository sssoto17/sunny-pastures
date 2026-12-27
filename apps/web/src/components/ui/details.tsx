import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

import { raised } from "./shared";

/** One fact of the details: its term, and its detail in words or as named pictures. */
interface Fact {
	readonly term: string;
	readonly detail: ReactNode;
	/** Shown in place of `detail` when given: each a 24 px picture beside its name. */
	readonly pictures?: readonly {
		readonly key: string;
		readonly picture: ReactNode;
		readonly name: string;
	}[];
}

export interface DetailsProps {
	/** The region's accessible name. */
	readonly label: string;
	/** Hidden from assistive tech: the title says what it is. */
	readonly picture: ReactNode;
	readonly title: string;
	/** After the title, tabular: "×9", "75 / 75". */
	readonly value: string;
	/** One muted line under the title. */
	readonly subtitle: string;
	readonly facts?: readonly Fact[];
	/** What the player can do here, under the facts. */
	readonly children?: ReactNode;
}

/**
 * The details of what is picked (#1265, decided in #1146): a linen panel with the picture, a
 * Fredoka title and its value, a muted line, then its facts as a list of terms and what the player
 * can do. Beside a grid on a wider screen, so the picture stands over the title there and beside
 * it on a phone. Pattern: a presentational atom with slots; rejected: a Panel the feature styles,
 * which would put type and colour outside the atoms (ADR-0010, section 6).
 */
export function Details({
	label,
	picture,
	title,
	value,
	subtitle,
	facts = [],
	children,
}: DetailsProps) {
	const styles = details();
	return (
		<section aria-label={label} className={styles.root()}>
			<div className={styles.head()}>
				<span aria-hidden className={styles.picture()}>
					{picture}
				</span>
				<div className={styles.words()}>
					<h4 className={styles.title()}>
						{title} <span className={styles.value()}>{value}</span>
					</h4>
					<p className={styles.subtitle()}>{subtitle}</p>
				</div>
			</div>
			{facts.length > 0 && (
				<dl className={styles.facts()}>
					{facts.map((fact) => (
						<div key={fact.term} className={styles.fact()}>
							<dt className={styles.term()}>{fact.term}</dt>
							<dd className={styles.detail()}>
								{fact.pictures === undefined
									? fact.detail
									: fact.pictures.map((item) => (
											<span key={item.key} className={styles.item()}>
												<span aria-hidden className={styles.itemPicture()}>
													{item.picture}
												</span>
												{item.name}
											</span>
										))}
							</dd>
						</div>
					))}
				</dl>
			)}
			{children}
		</section>
	);
}

const details = tv({
	slots: {
		root: `${raised} grid content-start gap-3 rounded-lg p-4 shadow-raised`,
		head: "flex items-center gap-3 @xl:grid @xl:justify-items-start",
		picture: "grid size-12 shrink-0 place-items-center *:size-full *:object-contain",
		words: "grid gap-0.5",
		title: "font-display text-lg leading-tight font-semibold",
		value: "tabular-nums",
		subtitle: "text-sm text-muted",
		facts: "grid gap-1 text-sm",
		fact: "grid grid-cols-2 items-center gap-x-3 @xl:grid-cols-1",
		term: "font-bold",
		detail: "flex flex-wrap items-center gap-x-2.5 gap-y-0.5",
		item: "inline-flex items-center gap-1 whitespace-nowrap",
		itemPicture: "grid size-6 place-items-center *:size-full *:object-contain",
	},
});
