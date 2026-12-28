// Other expenses (ADR-092, issue #475): a cash entry with category 'other' and a head.

import i18n from '../i18n';

const t = i18n.t.bind(i18n);

/** Heads every company has. The owner adds more on the web. */
export const DEFAULT_HEADS = ['ration', 'water', 'tea', 'electricity', 'repairs'] as const;

const isDefault = (head: string): head is (typeof DEFAULT_HEADS)[number] => (DEFAULT_HEADS as readonly string[]).includes(head);

/** A custom head is the owner's own word, shown as typed. */
export const headText = (head: string): string =>
  isDefault(head) ? t(`siteCash.heads.${head}`) : head;
