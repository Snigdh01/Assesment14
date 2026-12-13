import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PosterCard } from './poster-card';
import { EmptyState, ErrorNote, LoadingGrid, RequireAuth } from './states';

describe('PosterCard', () => {
  it('links to the title and shows tier and format badges', () => {
    render(<PosterCard title={{ slug: 'orbital-drift', name: 'Orbital Drift', accessTier: 'free', kind: 'series', releaseYear: 2026 }} />);
    const links = screen.getAllByRole('link', { name: /Orbital Drift/ });
    expect(links[0]).toHaveAttribute('href', '/titles/orbital-drift');
    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('Series')).toBeInTheDocument();
    expect(screen.getByText('2026')).toBeInTheDocument();
  });

  it('renders an accessible progress indicator', () => {
    render(<PosterCard title={{ slug: 'night-shift', name: 'Night Shift' }} progress={{ percent: 42 }} />);
    expect(screen.getByLabelText('42% watched')).toBeInTheDocument();
  });
});

describe('shared states', () => {
  it('renders an error alert with a retry action', () => {
    let retried = false;
    render(<ErrorNote message="Network unavailable" onRetry={() => { retried = true; }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable');
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(retried).toBe(true);
  });

  it('renders an empty state with a custom action', () => {
    render(<EmptyState title="Nothing here" body="Try another filter." action={<a href="/browse">Browse</a>} />);
    expect(screen.getByRole('heading', { name: 'Nothing here' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse' })).toHaveAttribute('href', '/browse');
  });

  it('exposes a loading grid to assistive technology', () => {
    render(<LoadingGrid count={3} />);
    expect(screen.getByLabelText('Loading titles')).toHaveAttribute('aria-busy', 'true');
  });

  it('offers sign-in and registration to anonymous visitors', () => {
    render(<RequireAuth title="Sign in to watch" />);
    expect(screen.getByRole('heading', { name: 'Sign in to watch' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register');
  });
});
