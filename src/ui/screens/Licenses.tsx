import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { COLUMN } from '../../core/layout';
import { LICENSES, type LicenseGroup } from '../../core/licensesData';
import { Button, Card, Label, usePageEnd } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { size, space, useColors, useContentMax, weight } from '../theme';

/** Settings, Licenses: whose words, fonts and software the app is made with, and the license each is under (scripts/build-licenses.mjs gathers them). */
export function LicensesScreen() {
  const pageEnd = usePageEnd();
  const contentWidth = useContentMax(COLUMN.form);
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Licenses" small column={COLUMN.form} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: pageEnd, gap: space.xl, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        {LICENSES.map((group) => (
          <LicenseGroupCard key={group.title} group={group} />
        ))}
      </ScrollView>
    </View>
  );
}

function LicenseGroupCard({ group }: { group: LicenseGroup }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const soft = { color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4 };
  return (
    <View style={{ gap: space.sm }}>
      <Label>{group.title}</Label>
      <Card style={{ padding: space.lg, gap: space.lg }}>
        {group.entries.map((e) => (
          <View key={e.name} style={{ gap: space.xxs }}>
            <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{e.name}</Text>
            {e.lines.map((l) => (
              <Text key={l} style={soft}>
                {l}
              </Text>
            ))}
          </View>
        ))}
        <View style={{ alignItems: 'flex-start', gap: space.md }}>
          <Button title={open ? 'Hide the license' : 'Read the license'} small accessibilityLabel={`${open ? 'Hide' : 'Read'} the ${group.license}`} onPress={() => setOpen(!open)} />
          {open ? (
            <View style={{ gap: space.sm }}>
              <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{group.license}</Text>
              {group.text.map((p, i) => (
                <Text key={i} selectable style={soft}>
                  {p}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      </Card>
    </View>
  );
}
