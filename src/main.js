import { Actor, log } from 'apify';

const API_ENDPOINT = 'https://api.bouncezero.io/api/v1/verify';
const USER_AGENT = 'BounceZero-Apify-Actor/1.0 (+https://bouncezero.io)';

function parseInputEmails(input) {
    const seen = new Set();
    const out = [];
    const pushClean = (raw) => {
        const s = String(raw || '').trim().toLowerCase();
        if (!s || !s.includes('@') || s.length > 254) return;
        if (!seen.has(s)) {
            seen.add(s);
            out.push(s);
        }
    };
    if (Array.isArray(input.emails)) {
        for (const item of input.emails) pushClean(item);
    }
    if (typeof input.emailsText === 'string' && input.emailsText.trim()) {
        for (const part of input.emailsText.split(/[\r\n,;]+/)) pushClean(part);
    }
    return out;
}

async function verifySingleEmail(email, apiKey, maxRetries = 3) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 45000);
        try {
            const resp = await fetch(API_ENDPOINT, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-API-Key': apiKey,
                    'User-Agent': USER_AGENT,
                },
                body: JSON.stringify({ email }),
                signal: controller.signal,
            });
            clearTimeout(timer);

            if (resp.status === 401 || resp.status === 403) {
                const errBody = await resp.json().catch(() => ({}));
                const msg = errBody.detail || `Authentication rejected (HTTP ${resp.status}). Check your BounceZero API key.`;
                const fatal = new Error(msg);
                fatal.fatal = true;
                throw fatal;
            }
            if (resp.status === 402) {
                const fatal = new Error('BounceZero credit balance reached 0 (HTTP 402). Top up at https://app.bouncezero.io/credits');
                fatal.fatal = true;
                fatal.code = 'CREDITS_EXHAUSTED';
                throw fatal;
            }
            if ((resp.status === 429 || resp.status >= 500) && attempt < maxRetries) {
                const waitMs = Math.min(8000, 750 * Math.pow(2, attempt - 1));
                await new Promise((r) => setTimeout(r, waitMs));
                continue;
            }
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
                return {
                    email,
                    classification: 'unknown',
                    is_deliverable: null,
                    score: null,
                    provider: null,
                    is_catch_all: false,
                    is_disposable: false,
                    is_role_account: false,
                    credit_charged: 0,
                    error: data.detail || `HTTP ${resp.status}`,
                };
            }
            const topCls = String(data.classification || data.status || 'unknown').toLowerCase();
            const rawInternal = String((data.metadata && data.metadata.internal_classification) || topCls).toLowerCase();
            const classification = rawInternal === 'valid' ? 'verified' : rawInternal;
            const isUnknown = classification === 'unknown' || topCls === 'unknown';
            const refunded = Boolean((data.metadata && data.metadata.refunded === true) || isUnknown);
            const checks = data.checks || {};
            return {
                email: data.email || email,
                classification,
                is_deliverable: typeof data.is_deliverable === 'boolean'
                    ? data.is_deliverable
                    : (classification === 'verified' ? true : (classification === 'invalid' || classification === 'disposable' ? false : null)),
                score: typeof data.score === 'number' ? data.score : null,
                provider: (data.metadata && data.metadata.provider) || data.provider || null,
                is_catch_all: Boolean(classification === 'catch_all' || checks.not_catch_all === false || data.is_catch_all),
                is_disposable: Boolean(classification === 'disposable' || checks.not_disposable === false || data.is_disposable),
                is_role_account: Boolean(checks.not_role_account === false || data.is_role_account),
                credit_charged: refunded ? 0 : 1,
            };
        } catch (err) {
            clearTimeout(timer);
            if (err && err.fatal) throw err;
            if (attempt < maxRetries) {
                await new Promise((r) => setTimeout(r, 1000 * attempt));
                continue;
            }
            return {
                email,
                classification: 'unknown',
                is_deliverable: null,
                score: null,
                provider: null,
                is_catch_all: false,
                is_disposable: false,
                is_role_account: false,
                credit_charged: 0,
                error: err && err.message ? err.message : 'Request timeout',
            };
        }
    }
}

await Actor.init();

try {
    const input = (await Actor.getInput()) || {};
    const apiKey = String(input.apiKey || process.env.BOUNCEZERO_API_KEY || '').trim();
    if (!apiKey) {
        throw new Error('Missing apiKey. Create a free BounceZero API key (100 free credits) at https://app.bouncezero.io/auth?view=register');
    }

    const emails = parseInputEmails(input);
    if (emails.length === 0) {
        log.warning('No valid email addresses supplied in emails or emailsText.');
        await Actor.setValue('SUMMARY', { total_input: 0, processed: 0 });
        await Actor.exit();
    }

    const concurrency = Math.max(1, Math.min(25, Number(input.concurrency) || 8));
    const onlySafeToSend = Boolean(input.onlySafeToSend);

    log.info(`Starting BounceZero verification for ${emails.length} unique email(s) at concurrency ${concurrency}.`);

    const summary = {
        total_input: emails.length,
        processed: 0,
        verified: 0,
        invalid: 0,
        catch_all: 0,
        disposable: 0,
        unknown_free: 0,
        credits_charged_est: 0,
        stopped_early_reason: null,
    };

    let cursor = 0;
    let fatalError = null;

    async function worker() {
        while (!fatalError) {
            const idx = cursor++;
            if (idx >= emails.length) return;
            const target = emails[idx];
            try {
                const row = await verifySingleEmail(target, apiKey);
                summary.processed += 1;
                if (row.classification === 'verified') summary.verified += 1;
                else if (row.classification === 'invalid') summary.invalid += 1;
                else if (row.classification === 'catch_all') summary.catch_all += 1;
                else if (row.classification === 'disposable') summary.disposable += 1;
                else summary.unknown_free += 1;

                summary.credits_charged_est += row.credit_charged;

                if (!onlySafeToSend || row.classification === 'verified') {
                    await Actor.pushData(row);
                }
            } catch (err) {
                if (err && err.code === 'CREDITS_EXHAUSTED') {
                    summary.stopped_early_reason = err.message;
                    fatalError = err;
                    return;
                }
                fatalError = err;
                return;
            }
        }
    }

    const workers = Array.from({ length: Math.min(concurrency, emails.length) }, () => worker());
    await Promise.all(workers);

    await Actor.setValue('SUMMARY', summary);
    log.info('BounceZero verification summary', summary);

    if (fatalError && fatalError.code !== 'CREDITS_EXHAUSTED') {
        throw fatalError;
    }
} finally {
    await Actor.exit();
}
