import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from '@/app/App';
import { STORE } from '@/core/storage';
import SiteApp from '@/site/SiteApp';

describe('Liquid Glass UI smoke tests', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('renders Chronos App and switches across all four Liquid Glass pages', () => {
    localStorage.setItem('chronos.web.demo-seen.v1', '1');
    render(<App />);

    expect(screen.getByRole('heading', { name: '今日安排' })).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /番茄钟/ }));
    expect(screen.getByRole('heading', { name: '今日番茄' })).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /统计/ }));
    expect(screen.getByRole('heading', { name: '周期投入概览' })).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /设置/ }));
    expect(screen.getByText('外观与 Liquid Glass 动效')).toBeTruthy();
  });

  it('opens profile modal with avatar upload input and 8 preset swatches for signed-in user', async () => {
    localStorage.setItem('chronos.web.demo-seen.v1', '1');
    localStorage.setItem(
      STORE,
      JSON.stringify({
        schemaVersion: 3,
        theme: 'light',
        user: { email: 'demo@chronos.app', nickname: '林深', avatar: 0, avatarData: '' },
      })
    );
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: '管理账号与头像' }));
    await waitFor(() => {
      expect(screen.getByText('账号与个人资料')).toBeTruthy();
    });

    expect(screen.getByLabelText('选择头像图片')).toBeTruthy();
    expect(screen.getByRole('button', { name: /上传照片/ })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /预设头像 / })).toHaveLength(8);
  });

  it('adds a task from Today using quick duration chip and returns cleanly to Today', async () => {
    localStorage.setItem('chronos.web.demo-seen.v1', '1');
    render(<App />);

    fireEvent.click(screen.getAllByRole('button', { name: /加一项/ })[0]);
    await waitFor(() => {
      expect(screen.getByText('新增计划时段')).toBeTruthy();
    });

    const titleInput = screen.getByPlaceholderText('例如：深度工作 / 刷题 / 英语阅读') as HTMLInputElement;
    fireEvent.input(titleInput, { target: { value: '高数真题精练' } });
    fireEvent.change(titleInput, { target: { value: '高数真题精练' } });
    expect(titleInput.value).toBe('高数真题精练');
    const btn90 = screen.getByRole('button', { name: '90 分' });
    fireEvent.click(btn90);
    await waitFor(() => {
      const endLabel = screen.getByText('结束时间').parentElement;
      expect(endLabel?.textContent).toContain('共 90 分');
    });

    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => {
      expect(screen.queryByText('新增计划时段')).toBeNull();
      expect(screen.getByText('高数真题精练')).toBeTruthy();
    });
  });

  it('renders Liquid Glass Product Website with interactive tabs and APK links', () => {
    render(<SiteApp />);

    expect(screen.getByText(/把计划排进一天/)).toBeTruthy();
    expect(screen.getByText('从计划到复盘')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: '番茄专注' }));
    expect(screen.getByText('倒计时与正计时自由切换')).toBeTruthy();
  });
});
