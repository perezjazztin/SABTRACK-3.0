import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from '@/components/ui/Pagination';

describe('Pagination', () => {
  it('shows the matching range and compact navigation and allows changing page size', () => {
    const setPage = vi.fn();
    const setPageSize = vi.fn();
    render(<Pagination page={2} pageSize={10} total={1201} setPage={setPage} setPageSize={setPageSize} label="reports" />);
    expect(screen.getByText('Showing 11–20 of 1,201 reports')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 121')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'First page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Page 4' }));
    fireEvent.click(screen.getByRole('button', { name: 'Last page' }));
    expect(setPage.mock.calls).toEqual([[1], [1], [3], [4], [121]]);
    fireEvent.change(screen.getByLabelText('Per page'), { target: { value: '50' } });
    expect(setPageSize).toHaveBeenCalledWith(50);
  });

  it('disables boundary controls and hides an empty pager', () => {
    const props = { page: 1, pageSize: 10, setPage: vi.fn(), setPageSize: vi.fn(), label: 'reports' };
    const { rerender } = render(<Pagination {...props} total={11} />);
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled();
    rerender(<Pagination {...props} page={2} total={11} />);
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    rerender(<Pagination {...props} total={0} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
