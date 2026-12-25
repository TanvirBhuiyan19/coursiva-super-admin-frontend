import type { Meta, StoryObj } from '@storybook/react-vite';
import { Disclosure } from './Disclosure';

const meta = {
  title: 'UI/Disclosure',
  component: Disclosure,
  args: {
    title: 'Webhook setup',
    heading: 3,
    icon: 'webhook',
    children: (
      <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
        <li>Open the provider’s webhook page.</li>
        <li>Add the endpoint URL and the events.</li>
        <li>Paste the signing secret into the card.</li>
      </ol>
    ),
  },
  decorators: [
    (Story) => (
      <div className="card" style={{ maxWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Disclosure>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Closed by default: the row still shows the warning the operator must notice. */
export const WithWarning: Story = {
  args: {
    status: { tone: 'bad', text: 'No secret: webhook deliveries are refused' },
  },
};
export const Open: Story = {
  args: {
    defaultOpen: true,
    status: { tone: 'good', text: 'Secret set · last delivery 3 min ago' },
  },
};
/** A how-to guide with no status line. */
export const Guide: Story = { args: { icon: 'guide', title: 'How to connect Stripe' } };
