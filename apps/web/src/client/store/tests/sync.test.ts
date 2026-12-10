import { describe, expect, it } from "vitest";

import type { Action } from "@sunny-pastures/sim";

import type { ActionRequest } from "../../api";
import type { PendingAction } from "../pending";
import { sendPending, type ReportCounts } from "../sync";
import { accept, newEnvelope } from "./fakeApi";

const plant: Action = { type: "plant", plot: 0, crop: "wheat" };

describe("sendPending's report (MUST-19.2, #966)", () => {
	it.each([
		[
			"caps predicted at 1000",
			{ predicted: 1500, reconciled: 10 },
			{ predicted: 1000, reconciled: 10 },
		],
		[
			"holds reconciled to the capped predicted",
			{ predicted: 1500, reconciled: 1200 },
			{ predicted: 1000, reconciled: 1000 },
		],
	])("%s, keeping the rest for the next send", async (_, counts: ReportCounts, sent) => {
		const envelope = newEnvelope(0);
		let pending: readonly PendingAction[] = [{ action: plant, idempotencyKey: "k", at: 0 }];
		const requests: ActionRequest[] = [];
		const before = { ...counts };
		const undone: string[] = [];

		await sendPending({
			api: {
				sendAction: (request) => {
					requests.push(request);
					return Promise.resolve(accept(envelope, plant, 0));
				},
			},
			get: () => ({ pending, confirmed: envelope }),
			confirm: (_farm, rest) => {
				pending = rest;
				return true;
			},
			undo: (key) => {
				undone.push(key);
			},
			setReconnecting: (isReconnecting) => {
				expect(isReconnecting).toBe(false);
			},
			isReconciled: () => false,
			counts,
		});

		expect([requests.map((request) => request.report), undone]).toEqual([[sent], []]);
		// The 200 took off what the report held; the answered action counts once more.
		expect(counts).toEqual({
			predicted: before.predicted - sent.predicted + 1,
			reconciled: before.reconciled - sent.reconciled,
		});
	});
});
