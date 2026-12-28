// The card on top of a list screen: what the list adds up to.

import { Card } from './Card';
import { Text } from './Text';

export function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <Text variant="small">{label}</Text>
      <Text variant="title" bold>
        {value}
      </Text>
    </Card>
  );
}
