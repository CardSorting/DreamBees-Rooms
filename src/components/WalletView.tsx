'use client';

/**
 * DreamBees Rooms - Web3 Studio Wallet & Treasury View
 */

import React, { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppContext } from '../context/AppContext';

export function WalletView() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchParams = useSearchParams();
  const { walletManager } = useAppContext();

  useEffect(() => {
    if (!containerRef.current) return;

    const tab = searchParams.get('tab');
    const action = searchParams.get('action');

    if (tab === 'portfolio' || tab === 'activity' || tab === 'staking') {
      walletManager.activeTab = tab;
    }

    walletManager.render(containerRef.current);

    if (action === 'deposit') {
      walletManager.deposit(100);
    } else if (action === 'send') {
      const sendInput = containerRef.current.querySelector('#wallet-send-recipient-input') as HTMLInputElement | null;
      if (sendInput) {
        sendInput.focus();
        sendInput.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [walletManager, searchParams]);

  return (
    <div className="wallet-viewport" ref={containerRef} style={{ display: 'block' }} />
  );
}
