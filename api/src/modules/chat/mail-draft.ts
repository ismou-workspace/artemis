/*
 * What Artemis knows of the Mail app: the names of its types, its send operation and the parts of
 * the form it takes (`@ismou-workspace/mail-contracts` is not on npm: its names are stable, and
 * `test/modules/chat/mail-tools.test.ts` holds the shape). Mail fills what a person never types
 * (dates, ids, folders, threading headers): Artemis gives only the draft's words.
 */

export const MAIL_MAILBOX_TYPE = 'mail.mailbox';
export const MAIL_EMAIL_TYPE = 'mail.email';
/** The operation sending an email written at once (of a mailbox) or a draft (of an email). */
export const MAIL_SEND_OPERATION = 'send';
const MAIL_DRAFT_PART = 'draft';

/** What a draft says: the words, for Mail to turn into an email. */
export interface MailWords {
  to: readonly string[];
  cc: readonly string[];
  bcc: readonly string[];
  subject: string;
  body: string;
  /** An email of the same mailbox it answers. */
  replyTo: string | null;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** A plain text as HTML: blank lines separate paragraphs, a line break stays one. */
export function htmlOfText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n{2,}/)
    .filter((paragraph) => paragraph !== '')
    .map(
      (paragraph) =>
        `<p>${paragraph.replace(/[&<>"]/g, (character) => ESCAPES[character] ?? character).replaceAll('\n', '<br>')}</p>`,
    )
    .join('');
}

/** The form Mail takes to create a draft or to send an email at once (`MailDraftInput`). */
export function draftFormOf(from: string, words: MailWords): FormData {
  const addresses = (list: readonly string[]) => list.map((address) => ({ address, name: null }));
  const form = new FormData();
  form.set(
    MAIL_DRAFT_PART,
    JSON.stringify({
      from,
      to: addresses(words.to),
      cc: addresses(words.cc),
      bcc: addresses(words.bcc),
      subject: words.subject,
      html: htmlOfText(words.body),
      replyTo: words.replyTo,
    }),
  );
  return form;
}
