import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResponsiveImage } from './ResponsiveImage';

const SRC = 'https://img.example.com/schools/x/img/3fa9c1d2e4b5a6978f01.webp';
const edge = (w: number) =>
  `https://img.example.com/cdn-cgi/image/width=${w},quality=80,format=webp,fit=scale-down/schools/x/img/3fa9c1d2e4b5a6978f01.webp`;
const SRCSET = [400, 800, 1200].map((w) => `${edge(w)} ${w}w`).join(', ');
const PLACEHOLDER = 'data:image/webp;base64,UklGRg==';
const image = { src: SRC, width: 1200, height: 675, srcset: SRCSET, placeholder: PLACEHOLDER };

describe('ResponsiveImage', () => {
  it('renders the edge srcset and sizes with the master size, lazily, over the placeholder', () => {
    render(<ResponsiveImage image={image} alt="Cover" sizes="(max-width: 720px) 100vw, 320px" />);
    const img = screen.getByRole('img', { name: 'Cover' });
    expect(img).toHaveAttribute('src', SRC);
    expect(img).toHaveAttribute('srcset', SRCSET);
    expect(img).toHaveAttribute('sizes', '(max-width: 720px) 100vw, 320px');
    expect(img).toHaveAttribute('width', '1200');
    expect(img).toHaveAttribute('height', '675');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('decoding', 'async');
    expect(img).not.toHaveAttribute('fetchpriority');
    expect(img.style.backgroundImage).toContain(PLACEHOLDER);
    fireEvent.load(img);
    expect(img.style.backgroundImage).toBe('');
  });

  it('leaves srcset and sizes out when the edge is off', () => {
    render(<ResponsiveImage image={{ ...image, srcset: null }} alt="Cover" sizes="320px" width={320} height={180} />);
    const img = screen.getByRole('img', { name: 'Cover' });
    expect(img).toHaveAttribute('src', SRC);
    expect(img).not.toHaveAttribute('srcset');
    expect(img).not.toHaveAttribute('sizes');
    expect(img).toHaveAttribute('width', '320');
    expect(img).toHaveAttribute('height', '180');
  });

  it('loads the hero image at once with high priority', () => {
    render(<ResponsiveImage image={image} alt="Hero" eager />);
    const img = screen.getByRole('img', { name: 'Hero' });
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('fetchpriority', 'high');
  });

  it('renders a plain img for a URL without a descriptor', () => {
    render(<ResponsiveImage url="https://legacy.example.com/logo.png" alt="Logo" width={40} height={40} />);
    const img = screen.getByRole('img', { name: 'Logo' });
    expect(img).toHaveAttribute('src', 'https://legacy.example.com/logo.png');
    expect(img).not.toHaveAttribute('srcset');
    expect(img).not.toHaveAttribute('sizes');
    expect(img.getAttribute('style')).toBeNull();
  });

  it('renders nothing without an image', () => {
    const { container } = render(<ResponsiveImage image={null} url={null} alt="" />);
    expect(container).toBeEmptyDOMElement();
  });
});
