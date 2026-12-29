// A site's More tab: the rest of the site's screens as a grid. Reads only the user's mirror.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useAccess } from '../auth/capture-access-context';
import type { DeviceDb } from '../db/device-db';
import { moreGrid, type GridKey } from '../lib/more-grid';
import { readModuleOn, readSites, type AddOnModule } from '../sync/pull';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { Text } from '../ui/Text';
import { ScreenTitle } from './ScreenTitle';

export interface SiteMoreScreenProps {
  openDb: () => Promise<DeviceDb>;
  userId: string;
  siteId: string;
  onOpen: (key: GridKey) => void;
}

export function SiteMoreScreen({ openDb, userId, siteId, onOpen }: SiteMoreScreenProps) {
  const { t } = useTranslation();
  const access = useAccess();
  const [site, setSite] = useState<{ name?: string; on: AddOnModule[] }>({ on: [] });

  useEffect(() => {
    let cancelled = false;
    openDb()
      .then(async (db) => {
        const found = (await readSites(db, userId)).find((s) => s.id === siteId);
        const on: AddOnModule[] = [];
        for (const module of ['material_requests', 'store', 'subcontractors', 'vehicles', 'team_tasks'] as const) {
          if (found && (await readModuleOn(db, userId, found.orgId, module))) on.push(module);
        }
        if (!cancelled) setSite({ name: found?.name, on });
      })
      // The core tiles still work; only an add-on tile stays hidden.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [openDb, userId, siteId]);

  return (
    <Screen>
      <ScreenTitle screen="site_more" siteName={site.name} />
      {moreGrid(access, site.on).map(({ group, keys }) => (
        <View key={group} style={styles.group}>
          <Text variant="heading" bold accessibilityRole="header">
            {t(`siteMore.${group}`)}
          </Text>
          <View style={styles.grid}>
            {keys.map((key) => (
              <View key={key} style={styles.tile}>
                <Button kind="secondary" label={t(`siteMore.${key}`)} onPress={() => onOpen(key)} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexBasis: '47%', flexGrow: 1 },
});
