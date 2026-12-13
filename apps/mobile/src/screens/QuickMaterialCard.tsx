// Log material from Today in three taps: Used or Received, the quantity, Save.
// Owner: Materials (Nikhil). It saves through saveMovement, so it works with no signal;
// the date is today and the reason is left for the full screen.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { DeviceDb } from '../db/device-db';
import { DAILY_KINDS, kindLabel, type MaterialKind } from '../materials/kinds';
import { formatMilli, MovementError, movementErrorText, movementStatusText } from '../materials/movement';
import { lastMovementSiteId, lastUsedMaterial, loadSiteMaterials, saveMovement, type SiteMaterials } from '../materials/movement-store';
import { usePoll } from '../lib/use-poll';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { StatusBadge } from '../ui/StatusBadge';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useTheme } from '../ui/useTheme';

export interface QuickMaterialCardProps {
  db: DeviceDb;
  /** The signed-in user: their movements and their copy of the sites only. */
  userId: string;
  sites: { id: string; name: string }[];
  /** The phone's clock. Tests pass their own. */
  now?: () => Date;
  /** How often the card re-reads the outbox to show a verdict. 0 turns it off. */
  pollMs?: number;
}

export function QuickMaterialCard({ db, userId, sites, now = () => new Date(), pollMs = 3000 }: QuickMaterialCardProps) {
  const { t } = useTranslation();
  const { tone } = useTheme();
  // undefined: the last-used site is not read yet. null: there is none.
  const [lastSite, setLastSite] = useState<string | null | undefined>(undefined);
  const [chosenSite, setChosenSite] = useState<string | null>(null);
  const [pickingSite, setPickingSite] = useState(false);
  const [data, setData] = useState<SiteMaterials | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [kind, setKind] = useState<MaterialKind | null>(null);
  const [quantity, setQuantity] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);

  const site = sites.find((s) => s.id === (chosenSite ?? lastSite)) ?? sites[0];
  const siteId = site?.id;

  useEffect(() => {
    void lastMovementSiteId(db, userId).then(setLastSite, () => setLastSite(null));
  }, [db, userId]);

  const refresh = useCallback(async () => {
    if (!siteId || lastSite === undefined) return;
    // A read that fails leaves the card as it was. The full materials screen reports read errors.
    setData(await loadSiteMaterials(db, userId, siteId).catch(() => null));
  }, [db, userId, siteId, lastSite]);
  usePoll(refresh, pollMs, true);

  if (!site || data === null || data.materials.length === 0) return null;
  const material = data.materials.find((m) => m.id === chosenId) ?? lastUsedMaterial(data);
  if (material === null) return null;
  const latest = data.recent[0];
  // The quantity of the last entry of this material and kind: one tap to repeat it, never filled in unasked.
  const previous =
    kind !== null && quantity === ''
      ? data.recent.find((r) => r.movement.materialId.toLowerCase() === material.id && r.movement.kind === kind)
      : undefined;

  function changeSite(id: string) {
    setChosenSite(id);
    setPickingSite(false);
    setChosenId(null);
    setKind(null);
    setQuantity('');
    setMessage(null);
    setData(null);
  }

  // One tap at a time: a second tap while the first is still saving would write a second record.
  async function save() {
    if (busy.current || material === null) return;
    busy.current = true;
    try {
      if (kind === null) throw new MovementError('kind_invalid');
      await saveMovement(db, userId, { materialId: material.id, kind, quantity, reason: '' }, now());
      setKind(null);
      setQuantity('');
      setMessage(null);
      await refresh();
    } catch (error) {
      setMessage(error instanceof MovementError ? movementErrorText(error.code) : t('siteMaterials.error.generic'));
    } finally {
      busy.current = false;
    }
  }

  const status = latest ? movementStatusText(latest.status, latest.reason) : null;

  return (
    <Card style={styles.card}>
      <Text variant="heading" bold accessibilityRole="header">
        {sites.length > 1 ? t('quickMaterial.titleAt', { name: material.name, site: site.name }) : t('quickMaterial.title', { name: material.name })}
      </Text>
      {sites.length > 1 && !pickingSite && <Button kind="ghost" label={t('quickMaterial.changeSite')} onPress={() => setPickingSite(true)} />}
      {pickingSite &&
        sites.map((s) => <Button key={s.id} kind={s.id === site.id ? 'primary' : 'secondary'} label={s.name} onPress={() => changeSite(s.id)} />)}
      {data.materials.length > 1 && !picking && (
        <Button kind="ghost" label={t('quickMaterial.change')} onPress={() => setPicking(true)} />
      )}
      {picking &&
        data.materials.map((m) => (
          <Button
            key={m.id}
            kind={m.id === material.id ? 'primary' : 'secondary'}
            label={m.name}
            onPress={() => {
              setChosenId(m.id);
              setPicking(false);
            }}
          />
        ))}
      <View style={styles.kinds}>
        {DAILY_KINDS.map((k) => (
          <Button
            key={k}
            label={kindLabel(k)}
            kind={kind === k ? 'primary' : 'secondary'}
            icon={kind === k ? 'ok' : undefined}
            onPress={() => setKind(k)}
            style={styles.kind}
          />
        ))}
      </View>
      <TextField
        label={t('siteMaterials.quantityIn', { unit: material.unit })}
        accessibilityLabel={t('quickMaterial.quantity', { name: material.name })}
        value={quantity}
        onChangeText={setQuantity}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
      />
      {previous && (
        <Button
          kind="ghost"
          label={t('quickMaterial.sameAsLast', { quantity: formatMilli(previous.movement.quantityMilli), unit: material.unit })}
          onPress={() => setQuantity(formatMilli(previous.movement.quantityMilli).replace(/,/g, ''))}
        />
      )}
      {message && (
        <Text color={tone.attention.text} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
      <Button label={t('siteMaterials.save')} onPress={() => void save()} />
      {latest && status && (
        <View accessibilityLiveRegion="polite">
          <Text variant="small">
            {t('siteMaterials.entry', {
              kind: kindLabel(latest.movement.kind),
              quantity: formatMilli(latest.movement.quantityMilli),
              unit: latest.unit,
              material: latest.materialName,
              date: latest.movement.occurredOn,
            })}
          </Text>
          <StatusBadge tone={status.tone} label={status.text} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  kinds: { flexDirection: 'row', gap: space.sm },
  kind: { flex: 1 },
});
