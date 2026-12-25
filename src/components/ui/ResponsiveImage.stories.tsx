import type { Meta, StoryObj } from '@storybook/react-vite';
import { ResponsiveImage } from './ResponsiveImage';

// A tiny inline image stands in for a master (no network in stories); the placeholder is a 1 px tint.
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAMzMzAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';

const meta = {
  title: 'UI/ResponsiveImage',
  component: ResponsiveImage,
  args: {
    alt: 'Course cover',
    image: { src: PIXEL, width: 1600, height: 900, srcset: null, placeholder: PIXEL },
    width: 320,
    height: 180,
    style: { borderRadius: 8, objectFit: 'cover' },
  },
} satisfies Meta<typeof ResponsiveImage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Descriptor: Story = {};
/** A legacy file or an external address: a plain image. */
export const UrlOnly: Story = { args: { image: null, url: PIXEL } };
