// The name and phone form on Profile (ADR-068). It checks the input as the database does, then hands
// the clean profile to `onSave`; a refused save is the caller's toast, so the form stays open to retry.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { cleanProfile, profileErrors, type Profile, type ProfileErrors } from '../auth/profile';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';

export interface ProfileEditFormProps {
  initial: Profile;
  onSave: (profile: Profile) => Promise<void>;
  onCancel: () => void;
}

export function ProfileEditForm({ initial, onSave, onCancel }: ProfileEditFormProps) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState(initial.fullName);
  const [phone, setPhone] = useState(initial.phone ?? '');
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const clean = cleanProfile({ fullName, phone });
    const found = profileErrors(clean);
    setErrors(found);
    if (found.name || found.phone) return;
    setBusy(true);
    try {
      await onSave(clean);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <TextField
        label={t('profile.name')}
        value={fullName}
        onChangeText={setFullName}
        autoComplete="name"
        textContentType="name"
        error={errors.name ? t(`profile.name_${errors.name}`) : undefined}
      />
      <TextField
        label={t('profile.phone')}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        error={errors.phone ? t('profile.phone_invalid') : undefined}
      />
      <Button label={t('profile.save')} onPress={() => void save()} busy={busy} disabled={busy} />
      <Button kind="ghost" label={t('profile.cancel')} onPress={onCancel} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: space.md } });
