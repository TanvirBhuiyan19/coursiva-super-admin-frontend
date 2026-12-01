import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Chip, ChipGroup, Seg, Select, Toggle, ToggleRow } from './Controls';

const meta = { title: 'UI/Controls', component: Chip, args: { children: 'Growth' } } satisfies Meta<typeof Chip>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Chips are for multi-select tags and removable tokens only; single-choice filters use `ChipGroup`. */
export const Chips: Story = {
  render: () => (
    <div className="hstack" style={{ gap: 8 }}>
      <Chip on>Selected</Chip>
      <Chip>Idle</Chip>
      <Chip accent on>
        Accent
      </Chip>
      <Chip disabled>Disabled</Chip>
    </div>
  ),
};

/** Up to six options: the compact segmented track (a radiogroup — arrow keys move and select). */
export const ChipGroupFilter: Story = {
  render: function Render() {
    const [value, setValue] = useState<'all' | 'Launch' | 'Growth' | 'Scale'>('all');
    return <ChipGroup label="Filter by plan" options={[['all', 'All'], 'Launch', 'Growth', 'Scale']} value={value} onChange={setValue} />;
  },
};

/** More than six options: a compact labelled select, so a long list never wraps into rows. */
export const ChipGroupLong: Story = {
  render: function Render() {
    const [value, setValue] = useState('All');
    return (
      <ChipGroup
        label="Filter by category"
        caption="Category"
        options={['All', 'Tenants', 'Billing', 'Flags', 'Security', 'Auth', 'Website', 'Assistant']}
        value={value}
        onChange={setValue}
      />
    );
  },
};

/** A page toolbar: captioned filters on the start side, search on the end side; wraps on narrow screens. */
export const ChipGroupsToolbar: Story = {
  render: function Render() {
    const [plan, setPlan] = useState<'all' | 'Launch' | 'Growth' | 'Scale'>('all');
    const [status, setStatus] = useState<'all' | 'Active' | 'Trial'>('all');
    return (
      <div className="toolbar">
        <div className="toolbar-group">
          <ChipGroup
            label="Filter by plan"
            caption="Plan"
            options={[['all', 'All'], 'Launch', 'Growth', 'Scale']}
            value={plan}
            onChange={setPlan}
          />
          <ChipGroup
            label="Filter by status"
            caption="Status"
            options={[['all', 'All'], 'Active', 'Trial']}
            value={status}
            onChange={setStatus}
          />
        </div>
        <input className="input" type="search" style={{ width: 240, maxWidth: '100%' }} aria-label="Search schools" placeholder="Search" />
      </div>
    );
  },
};

export const Segmented: Story = {
  render: function Render() {
    const [value, setValue] = useState<'Light' | 'Dark'>('Light');
    return (
      <div style={{ width: 200 }}>
        <Seg label="Interface theme" options={['Light', 'Dark']} value={value} onChange={setValue} />
      </div>
    );
  },
};

export const SegmentedCompact: Story = {
  render: function Render() {
    const [value, setValue] = useState<'7' | '30' | '90'>('30');
    return (
      <Seg
        size="sm"
        label="Period"
        options={[
          ['7', 'Last 7 days'],
          ['30', 'Last 30 days'],
          ['90', 'Last 90 days'],
        ]}
        value={value}
        onChange={setValue}
      />
    );
  },
};

export const Toggles: Story = {
  render: function Render() {
    const [on, setOn] = useState(true);
    return (
      <div className="stack" style={{ maxWidth: 420, gap: 12 }}>
        <Toggle label="Enable flag" on={on} onChange={setOn} />
        <ToggleRow
          label="Auto-suspend after failed dunning"
          sub="Suspend tenant access once all retries are exhausted."
          on={on}
          onChange={setOn}
        />
        <ToggleRow label="Disabled" on={false} disabled />
      </div>
    );
  },
};

export const SelectBox: Story = {
  render: function Render() {
    const [value, setValue] = useState<'3' | '4' | '5'>('3');
    return (
      <Select
        label="Payment retries"
        value={value}
        onChange={setValue}
        options={[
          ['3', '3 retries'],
          ['4', '4 retries'],
          ['5', '5 retries'],
        ]}
      />
    );
  },
};
