// The search box above a long list. It hides itself while the list is short, and says so when nothing matches.

import { useTranslation } from 'react-i18next';

import type { TextFilter } from '../lib/text-filter';
import { Text } from './Text';
import { TextField } from './TextField';
import { useTheme } from './useTheme';

export function SearchField({ filter, placeholder }: { filter: TextFilter<unknown>; placeholder: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!filter.searchable) return null;
  return (
    <>
      <TextField
        label={t('common.search')}
        placeholder={placeholder}
        value={filter.query}
        onChangeText={filter.setQuery}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {filter.noMatch && (
        <Text color={colors.muted} accessibilityLiveRegion="polite">
          {t('common.noMatch')}
        </Text>
      )}
    </>
  );
}
