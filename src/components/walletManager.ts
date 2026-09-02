/**
 * DreamBees Rooms - Studio Web3 Wallet & Treasury Manager
 * Completely unique full-page viewport for crypto treasury, Solana liquidity,
 * token assets portfolio, and real-time transaction ledger.
 */

import { IEventBus } from '../types/index';
import { SoundFx } from './soundFx';
import { DerivativesManager } from './derivativesManager';
import { PrestigeManager } from './prestigeManager';
import { ROUTES } from '../lib/routes';
import { navigateTo, updateSearchParam } from '../lib/navigation';

export interface WalletTransaction {
  id: string;
  type: 'deposit' | 'swap' | 'transfer' | 'prize' | 'gas';
  typeLabel: string;
  description: string;
  amountUsd: number;
  amountSol?: number;
  isPositive: boolean;
  status: 'confirmed' | 'pending';
  timestamp: string;
  txHash: string;
}

export class WalletManager {
  eventBus: IEventBus;
  derivativesManager?: DerivativesManager;
  prestigeManager?: PrestigeManager;
  mountContainer: HTMLElement | null = null;

  // Web3 Wallet State
  provider: 'Phantom' | 'Backpack' | 'Solflare' | 'MetaMask' = 'Phantom';
  network: 'Solana Mainnet-Beta' | 'Solana Devnet' | 'Base L2' = 'Solana Mainnet-Beta';
  address: string = '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP9';
  cashBalanceUsd: number = 2450.00;
  solPrice: number = 165.00;
  activeTab: 'portfolio' | 'activity' | 'staking' = 'portfolio';

  // Transaction Ledger
  transactions: WalletTransaction[] = [
    {
      id: 'tx-1',
      type: 'deposit',
      typeLabel: 'Deposit',
      description: 'Treasury Funding via Solana Pay',
      amountUsd: 1500.00,
      amountSol: 9.09,
      isPositive: true,
      status: 'confirmed',
      timestamp: '12m ago',
      txHash: '5xKd9p...38Lq'
    },
    {
      id: 'tx-2',
      type: 'swap',
      typeLabel: 'Swap Buy',
      description: 'Swapped $100 for 675,675 $QCAT',
      amountUsd: 100.00,
      isPositive: false,
      status: 'confirmed',
      timestamp: '1h ago',
      txHash: '3nRt2w...99Za'
    },
    {
      id: 'tx-3',
      type: 'prize',
      typeLabel: 'Tournament Prize',
      description: 'Battle Royale Round 16 Winner Dividend',
      amountUsd: 350.00,
      amountSol: 2.12,
      isPositive: true,
      status: 'confirmed',
      timestamp: '3h ago',
      txHash: '8wYm1b...41Vp'
    },
    {
      id: 'tx-4',
      type: 'swap',
      typeLabel: 'Swap Buy',
      description: 'Swapped $50 for 333,333 $AI',
      amountUsd: 50.00,
      isPositive: false,
      status: 'confirmed',
      timestamp: '5h ago',
      txHash: '7kLq0x...12Mn'
    },
    {
      id: 'tx-5',
      type: 'gas',
      typeLabel: 'Latent Compute',
      description: 'Substrate 4K Latent Synthesis Gas Fee',
      amountUsd: 4.50,
      isPositive: false,
      status: 'confirmed',
      timestamp: 'Yesterday',
      txHash: '2vPn5k...67Jb'
    }
  ];

  constructor(eventBus: IEventBus, derivativesManager?: DerivativesManager, prestigeManager?: PrestigeManager) {
    this.eventBus = eventBus;
    this.derivativesManager = derivativesManager;
    this.prestigeManager = prestigeManager;

    // Listen for external wallet actions
    this.eventBus.on('wallet-deposit-request', ({ amount }: { amount: number }) => {
      this.deposit(amount);
    });
  }

  getSolBalance(): number {
    return +(this.cashBalanceUsd / this.solPrice).toFixed(2);
  }

  getFormattedCashBalance(): string {
    return `$${this.cashBalanceUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  getTruncatedAddress(): string {
    return `${this.address.slice(0, 4)}...${this.address.slice(-4)}`;
  }

  getWalletState() {
    return {
      provider: this.provider,
      network: this.network,
      address: this.address,
      truncatedAddress: this.getTruncatedAddress(),
      cashBalanceUsd: this.cashBalanceUsd,
      formattedBalance: this.getFormattedCashBalance(),
      solBalance: this.getSolBalance()
    };
  }

  // Deposit funds into treasury
  deposit(amount: number): void {
    if (amount <= 0 || isNaN(amount)) return;
    this.cashBalanceUsd += amount;

    const newTx: WalletTransaction = {
      id: `tx-${Date.now()}`,
      type: 'deposit',
      typeLabel: 'Deposit',
      description: `Treasury Deposit (${this.provider})`,
      amountUsd: amount,
      amountSol: +(amount / this.solPrice).toFixed(2),
      isPositive: true,
      status: 'confirmed',
      timestamp: 'Just now',
      txHash: `${Math.random().toString(36).substring(2, 8)}...${Math.random().toString(36).substring(2, 6)}`
    };

    this.transactions.unshift(newTx);
    SoundFx.playSuccess();
    this.eventBus.emit('trigger-firework', { emoji: '💰' });
    this.eventBus.emit('wallet-updated', this.getWalletState());
    this.showToast(`✅ Successfully deposited $${amount.toFixed(2)} USD!`);

    if (this.mountContainer && this.mountContainer.style.display !== 'none') {
      this.render();
    }
  }

  // Transfer / Send funds
  send(toAddress: string, amountUsd: number): boolean {
    if (!toAddress || toAddress.trim().length < 4) {
      alert('⚠️ Please provide a valid recipient address or domain (e.g. solana.sol or 8xPt...)');
      return false;
    }
    if (amountUsd <= 0 || isNaN(amountUsd)) {
      alert('⚠️ Please enter a positive amount to transfer.');
      return false;
    }
    if (amountUsd > this.cashBalanceUsd) {
      alert(`⚠️ Insufficient funds! Your available balance is ${this.getFormattedCashBalance()}.`);
      return false;
    }

    this.cashBalanceUsd -= amountUsd;

    const newTx: WalletTransaction = {
      id: `tx-${Date.now()}`,
      type: 'transfer',
      typeLabel: 'Transfer',
      description: `Sent to ${toAddress.slice(0, 6)}...${toAddress.slice(-4)}`,
      amountUsd: amountUsd,
      amountSol: +(amountUsd / this.solPrice).toFixed(2),
      isPositive: false,
      status: 'confirmed',
      timestamp: 'Just now',
      txHash: `${Math.random().toString(36).substring(2, 8)}...${Math.random().toString(36).substring(2, 6)}`
    };

    this.transactions.unshift(newTx);
    SoundFx.playSuccess();
    this.eventBus.emit('wallet-updated', this.getWalletState());
    this.showToast(`🚀 Transferred $${amountUsd.toFixed(2)} to ${toAddress.slice(0, 6)}...`);

    if (this.mountContainer && this.mountContainer.style.display !== 'none') {
      this.render();
    }
    return true;
  }

  // Deduct funds on token purchase
  deduct(amountUsd: number, description: string): void {
    this.cashBalanceUsd = Math.max(0, this.cashBalanceUsd - amountUsd);
    this.transactions.unshift({
      id: `tx-${Date.now()}`,
      type: 'swap',
      typeLabel: 'Swap Buy',
      description,
      amountUsd,
      isPositive: false,
      status: 'confirmed',
      timestamp: 'Just now',
      txHash: `${Math.random().toString(36).substring(2, 8)}...${Math.random().toString(36).substring(2, 6)}`
    });
    this.eventBus.emit('wallet-updated', this.getWalletState());
  }

  // Add funds on token sell or payout
  addFunds(amountUsd: number, description: string): void {
    this.cashBalanceUsd += amountUsd;
    this.transactions.unshift({
      id: `tx-${Date.now()}`,
      type: 'swap',
      typeLabel: 'Swap Sell',
      description,
      amountUsd,
      isPositive: true,
      status: 'confirmed',
      timestamp: 'Just now',
      txHash: `${Math.random().toString(36).substring(2, 8)}...${Math.random().toString(36).substring(2, 6)}`
    });
    this.eventBus.emit('wallet-updated', this.getWalletState());
  }

  showToast(msg: string): void {
    const existing = document.querySelector('.wallet-toast-feedback');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'wallet-toast-feedback';
    toast.textContent = msg;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  // Calculate token holdings values
  getPortfolioDetails() {
    const holdings = this.derivativesManager?.userHoldings || {};
    const catalog = this.derivativesManager?.tokens || {};

    const assets = Object.entries(holdings)
      .filter(([_ticker, count]) => count > 0)
      .map(([ticker, count]) => {
        const token = catalog[ticker] || {
          ticker,
          symbol: ticker.replace('$', ''),
          name: `${ticker.replace('$', '')} Token`,
          price: 0.00015,
          marketCap: 150000,
          card: { image: '/assets/biomorphic_orchid_1788289722363.jpg' }
        };
        const valueUsd = +(count * token.price).toFixed(2);
        return {
          ...token,
          count,
          valueUsd
        };
      });

    const totalAssetsValue = assets.reduce((acc, a) => acc + a.valueUsd, 0);
    const totalNetWorth = +(this.cashBalanceUsd + totalAssetsValue).toFixed(2);

    return { assets, totalAssetsValue, totalNetWorth };
  }

  // Render the completely unique Wallet Viewport Page
  render(container?: HTMLElement): void {
    if (container) this.mountContainer = container;
    if (!this.mountContainer) return;

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tab = urlParams.get('tab');
      if (tab && ['portfolio', 'activity', 'staking'].includes(tab)) {
        this.activeTab = tab as any;
      }
    }

    const { assets, totalAssetsValue, totalNetWorth } = this.getPortfolioDetails();
    const solBalance = this.getSolBalance();
    const userRep = this.prestigeManager?.getUser ? this.prestigeManager.getUser('user')?.rep || 890 : 890;

    this.mountContainer.innerHTML = `
      <div class="wallet-page-wrapper">
        <!-- 1. Hero Header Card -->
        <div class="wallet-hero-card">
          <div class="wallet-hero-top-row">
            <div class="wallet-hero-left">
              <button class="wallet-back-btn" id="wallet-back-stream-btn" title="Return to Global Stream">
                <span>←</span> Back to Stream
              </button>
              <div class="wallet-hero-titles">
                <h1 class="wallet-hero-title">
                  <span>👛</span> Studio Web3 Vault & Treasury
                </h1>
                <p class="wallet-hero-subtitle">
                  High-velocity Solana treasury, cross-room token liquidity, and automated latent generation gas reserves.
                </p>
              </div>
            </div>

            <!-- Header Right Controls -->
            <div class="wallet-hero-actions-right">
              <button class="x-share-profile-btn" id="btn-share-wallet" title="Copy Canonical Treasury Permalink">
                <span>🔗 Share</span>
              </button>
              <!-- Network Badge -->
              <div class="wallet-network-badge">
                <span class="x-wallet-live-dot"></span>
                <span>${this.network}</span>
              </div>

              <!-- Provider Dropdown -->
              <select class="wallet-provider-selector" id="wallet-provider-select" title="Switch Web3 Provider">
                <option value="Phantom" ${this.provider === 'Phantom' ? 'selected' : ''}>⚡ Phantom</option>
                <option value="Backpack" ${this.provider === 'Backpack' ? 'selected' : ''}>🎒 Backpack</option>
                <option value="Solflare" ${this.provider === 'Solflare' ? 'selected' : ''}>🔥 Solflare</option>
                <option value="MetaMask" ${this.provider === 'MetaMask' ? 'selected' : ''}>🦊 MetaMask</option>
              </select>

              <!-- Address Copy Button -->
              <button class="wallet-copy-address-btn" id="wallet-hero-copy-addr" title="Copy Full Public Key">
                <span>📋</span>
                <span>${this.getTruncatedAddress()}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 2. 4-Stat Metric Cards Overview -->
        <div class="wallet-metrics-grid">
          <!-- Total Net Worth -->
          <div class="wallet-metric-card">
            <div class="wallet-metric-header">
              <span class="wallet-metric-label">Total Net Worth</span>
              <span class="wallet-metric-icon">💎</span>
            </div>
            <div class="wallet-metric-value">$${totalNetWorth.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div class="wallet-metric-sub">
              <b class="green">▲ +14.8%</b> 24h Portfolio PnL
            </div>
          </div>

          <!-- Solana Cash Balance -->
          <div class="wallet-metric-card">
            <div class="wallet-metric-header">
              <span class="wallet-metric-label">Solana Treasury Cash</span>
              <span class="wallet-metric-icon">🟣</span>
            </div>
            <div class="wallet-metric-value">${this.getFormattedCashBalance()}</div>
            <div class="wallet-metric-sub">
              <b class="purple">≈ ${solBalance} SOL</b> (@ $${this.solPrice}/SOL)
            </div>
          </div>

          <!-- Treasury & Tournament Assets -->
          <div class="wallet-metric-card">
            <div class="wallet-metric-header">
              <span class="wallet-metric-label">Treasury Assets & Rewards</span>
              <span class="wallet-metric-icon">🏆</span>
            </div>
            <div class="wallet-metric-value">$${totalAssetsValue.toFixed(2)}</div>
            <div class="wallet-metric-sub">
              <b class="blue">${assets.length} Active Rewards</b> in vault
            </div>
          </div>

          <!-- Staked Studio REP -->
          <div class="wallet-metric-card">
            <div class="wallet-metric-header">
              <span class="wallet-metric-label">Studio REP Staked</span>
              <span class="wallet-metric-icon">👑</span>
            </div>
            <div class="wallet-metric-value">${userRep} REP</div>
            <div class="wallet-metric-sub">
              <b class="green">Rank #2</b> Sovereign Curator Tier
            </div>
          </div>
        </div>

        <!-- 3. Quick Operations Section (Deposit & Transfer Module) -->
        <div class="wallet-operations-row">
          <!-- Instant Deposit Module -->
          <div class="wallet-op-card">
            <h3 class="wallet-op-title">
              <span>⚡</span> Fast Treasury Deposit (Simulation)
            </h3>
            <div class="wallet-deposit-chips-grid">
              <button class="wallet-deposit-chip" data-amt="50">+$50</button>
              <button class="wallet-deposit-chip" data-amt="100">+$100</button>
              <button class="wallet-deposit-chip" data-amt="250">+$250</button>
              <button class="wallet-deposit-chip" data-amt="500">+$500</button>
            </div>
            <div class="wallet-custom-amount-row">
              <input
                type="number"
                class="wallet-input-field"
                id="wallet-deposit-custom-input"
                placeholder="Custom USD amount (e.g. 1000)"
                min="1"
              />
              <button class="wallet-action-btn-primary" id="btn-wallet-custom-deposit">
                Deposit Funds
              </button>
            </div>
          </div>

          <!-- Fast Transfer Module -->
          <div class="wallet-op-card">
            <h3 class="wallet-op-title">
              <span>↗</span> Send / Transfer Liquidity
            </h3>
            <input
              type="text"
              class="wallet-input-field"
              id="wallet-send-recipient-input"
              placeholder="Recipient Solana address or SNS domain (e.g. elena.sol)"
            />
            <div class="wallet-custom-amount-row">
              <input
                type="number"
                class="wallet-input-field"
                id="wallet-send-amount-input"
                placeholder="Amount in USD"
                min="1"
              />
              <button class="wallet-action-btn-secondary" id="btn-wallet-execute-send">
                Transfer Now
              </button>
            </div>
          </div>
        </div>

        <!-- 4. Navigation Tabs (Assets Portfolio, Activity Ledger, Staking) -->
        <div class="wallet-tabs-bar">
          <button class="wallet-tab-btn ${this.activeTab === 'portfolio' ? 'active' : ''}" data-tab="portfolio">
            <span>🪙</span> Token Holdings (${assets.length})
          </button>
          <button class="wallet-tab-btn ${this.activeTab === 'activity' ? 'active' : ''}" data-tab="activity">
            <span>📜</span> Activity Ledger (${this.transactions.length})
          </button>
          <button class="wallet-tab-btn ${this.activeTab === 'staking' ? 'active' : ''}" data-tab="staking">
            <span>👑</span> REP Staking & Quota
          </button>
        </div>

        <!-- 5. Tab Views Content -->
        ${this.renderActiveTabContent(assets, userRep)}
      </div>
    `;

    this.attachHandlers();
  }

  // Render content according to active tab
  renderActiveTabContent(assets: any[], userRep: number): string {
    if (this.activeTab === 'portfolio') {
      return `
        <div class="wallet-assets-table-container">
          <table class="wallet-table">
            <thead>
              <tr>
                <th>Asset Token</th>
                <th>Price (USD)</th>
                <th>24h Change</th>
                <th>Holdings</th>
                <th>USD Value</th>
                <th>Market Cap</th>
                <th style="text-align: right;">Action</th>
              </tr>
            </thead>
            <tbody>
              <!-- Native SOL Row -->
              <tr>
                <td>
                  <div class="wallet-token-cell">
                    <div class="wallet-token-avatar" style="background: rgba(168, 85, 247, 0.2);">
                      <span>🟣</span>
                    </div>
                    <div class="wallet-token-meta">
                      <span class="wallet-token-name">Solana</span>
                      <span class="wallet-token-ticker">SOL • Native Gas</span>
                    </div>
                  </div>
                </td>
                <td class="wallet-mono-val">$${this.solPrice.toFixed(2)}</td>
                <td style="color: #10b981; font-weight: 700;">+6.4%</td>
                <td class="wallet-mono-val">${this.getSolBalance()} SOL</td>
                <td class="wallet-mono-val" style="color: #ffffff; font-weight: 800;">${this.getFormattedCashBalance()}</td>
                <td class="wallet-mono-val" style="color: #94a3b8;">$76.2B</td>
                <td style="text-align: right;">
                  <button class="wallet-trade-btn" id="btn-wallet-add-sol">
                    <span>⚡</span> Top-up
                  </button>
                </td>
              </tr>

              <!-- Tokens Rows -->
              ${assets.length === 0 ? `
                <tr>
                  <td colspan="7" style="text-align: center; padding: 40px; color: #94a3b8;">
                    No token rewards in vault yet. Compete in <a href="#" id="wallet-goto-tournaments" style="color: #38bdf8; font-weight: 600;">Battle Royale Tournaments</a> to win prizes & rewards!
                  </td>
                </tr>
              ` : assets.map(asset => `
                <tr>
                  <td>
                    <div class="wallet-token-cell">
                      <div class="wallet-token-avatar">
                        <img src="${asset.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg'}" alt="${asset.name}" />
                      </div>
                      <div class="wallet-token-meta">
                        <span class="wallet-token-name">${asset.name}</span>
                        <span class="wallet-token-ticker">${asset.ticker}</span>
                      </div>
                    </div>
                  </td>
                  <td class="wallet-mono-val">$${asset.price.toFixed(6)}</td>
                  <td style="color: #10b981; font-weight: 700;">+18.2%</td>
                  <td class="wallet-mono-val">${asset.count.toLocaleString()}</td>
                  <td class="wallet-mono-val" style="color: #ffffff; font-weight: 800;">$${asset.valueUsd.toFixed(2)}</td>
                  <td class="wallet-mono-val" style="color: #94a3b8;">$${(asset.marketCap / 1000).toFixed(0)}K</td>
                  <td style="text-align: right;">
                    <button class="wallet-trade-btn wallet-token-vault-btn" data-ticker="${asset.ticker}">
                      <span>🔒</span> Vault
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (this.activeTab === 'activity') {
      return `
        <div class="wallet-assets-table-container">
          <table class="wallet-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Type</th>
                <th>Description</th>
                <th>Amount (USD)</th>
                <th>Timestamp</th>
                <th style="text-align: right;">Tx Hash</th>
              </tr>
            </thead>
            <tbody>
              ${this.transactions.map(tx => `
                <tr>
                  <td>
                    <span class="wallet-tx-status-badge ${tx.status}">
                      <span>●</span> Confirmed
                    </span>
                  </td>
                  <td>
                    <span class="wallet-tx-type-pill ${tx.type}">${tx.typeLabel}</span>
                  </td>
                  <td>
                    <span style="font-weight: 600; color: #ffffff;">${tx.description}</span>
                  </td>
                  <td class="wallet-mono-val" style="color: ${tx.isPositive ? '#10b981' : '#f87171'}; font-weight: 800;">
                    ${tx.isPositive ? '+' : '-'}$${tx.amountUsd.toFixed(2)}
                  </td>
                  <td style="color: #94a3b8; font-size: 12px;">${tx.timestamp}</td>
                  <td style="text-align: right;">
                    <a href="https://solscan.io" target="_blank" rel="noreferrer" class="wallet-tx-hash-link">
                      ${tx.txHash} ↗
                    </a>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // Staking Tab
    return `
      <div class="wallet-assets-table-container" style="padding: 28px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 14px;">
          <div>
            <h3 style="margin: 0; font-size: 18px; color: #ffffff;">👑 Studio Sovereign Reputation Staking</h3>
            <p style="margin: 4px 0 0 0; font-size: 13px; color: #94a3b8;">
              Stake your curator reputation points to unlock daily 4K GPU latent generation compute credits and earn 2.5% protocol royalties.
            </p>
          </div>
          <div style="background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.3); padding: 8px 16px; border-radius: var(--radius-full); font-size: 13px; font-weight: 700; color: #fbbf24;">
            Available REP: <b>${userRep}</b>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px;">
          <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 18px;">
            <div style="font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase;">Active Compute Staking</div>
            <div style="font-size: 22px; font-weight: 800; color: #ffffff; font-family: var(--font-mono); margin: 6px 0;">500 REP Staked</div>
            <div style="font-size: 12px; color: #10b981; font-weight: 600;">⚡ 100 Free 4K Generations / Day</div>
          </div>

          <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 18px;">
            <div style="font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase;">Curator Royalty Yield</div>
            <div style="font-size: 22px; font-weight: 800; color: #ffffff; font-family: var(--font-mono); margin: 6px 0;">$84.20 USD</div>
            <div style="font-size: 12px; color: #a855f7; font-weight: 600;">Earned from remix licensing fees</div>
          </div>
        </div>
      </div>
    `;
  }

  // Attach interactive DOM event handlers
  attachHandlers(): void {
    if (!this.mountContainer) return;

    // 1. Back to Stream Button
    this.mountContainer.querySelector('#wallet-back-stream-btn')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.eventBus.emit('exit-tournament');
      navigateTo(ROUTES.room('mainstream'));
    });

    // 2. Copy Full Public Key
    this.mountContainer.querySelector('#wallet-hero-copy-addr')?.addEventListener('click', () => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(this.address);
        SoundFx.playPop();
        this.showToast('📋 Public key copied to clipboard!');
      }
    });

    // 3. Provider Selector
    const provSelect = this.mountContainer.querySelector('#wallet-provider-select') as HTMLSelectElement | null;
    provSelect?.addEventListener('change', (e) => {
      const target = e.target as HTMLSelectElement;
      this.provider = target.value as any;
      SoundFx.playPop();
      this.eventBus.emit('wallet-updated', this.getWalletState());
      this.render();
      this.showToast(`Provider switched to ${this.provider}`);
    });

    // 4. Quick Deposit Preset Chips
    this.mountContainer.querySelectorAll('.wallet-deposit-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const amt = parseFloat(chip.getAttribute('data-amt') || '50');
        this.deposit(amt);
      });
    });

    // 5. Custom Deposit Button
    this.mountContainer.querySelector('#btn-wallet-custom-deposit')?.addEventListener('click', () => {
      const input = this.mountContainer?.querySelector('#wallet-deposit-custom-input') as HTMLInputElement | null;
      const amt = parseFloat(input?.value || '0');
      if (amt > 0) {
        this.deposit(amt);
        if (input) input.value = '';
      } else {
        alert('⚠️ Please enter a valid deposit amount.');
      }
    });

    // 6. Transfer / Send Button
    this.mountContainer.querySelector('#btn-wallet-execute-send')?.addEventListener('click', () => {
      const toInput = this.mountContainer?.querySelector('#wallet-send-recipient-input') as HTMLInputElement | null;
      const amtInput = this.mountContainer?.querySelector('#wallet-send-amount-input') as HTMLInputElement | null;
      const toAddr = toInput?.value.trim() || '';
      const amt = parseFloat(amtInput?.value || '0');

      if (this.send(toAddr, amt)) {
        if (toInput) toInput.value = '';
        if (amtInput) amtInput.value = '';
      }
    });

    // 6b. Focus Send Input Helper
    const focusSendInput = () => {
      const input = this.mountContainer?.querySelector('#wallet-send-recipient-input') as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.scrollIntoView({ behavior: 'smooth' });
      }
    };
    this.mountContainer.querySelector('#btn-wallet-quick-send')?.addEventListener('click', focusSendInput);

    // 6. Network Switcher Selector
    const netSelect = this.mountContainer.querySelector('#wallet-network-select') as HTMLSelectElement | null;
    netSelect?.addEventListener('change', (e) => {
      const target = e.target as HTMLSelectElement;
      this.network = target.value as any;
      SoundFx.playPop();
      this.render();
      this.showToast(`Network switched to ${this.network}`);
    });

    // Share Treasury Permalink
    this.mountContainer.querySelector('#btn-share-wallet')?.addEventListener('click', () => {
      const canonical = `https://dreambeesai.com${ROUTES.wallet({ tab: this.activeTab === 'portfolio' ? undefined : this.activeTab })}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(canonical);
        SoundFx.playSuccess();
        const toast = document.querySelector('#multiplayer-toast-container');
        if (toast) {
          const item = document.createElement('div');
          item.className = 'collab-toast active';
          item.innerHTML = `<span>🔗</span> Treasury Link Copied!`;
          toast.appendChild(item);
          setTimeout(() => item.remove(), 2500);
        }
      }
    });

    // 7. Tabs Switching
    this.mountContainer.querySelectorAll('.wallet-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab') as any;
        if (tab) {
          this.activeTab = tab;
          SoundFx.playPop();
          updateSearchParam('tab', tab === 'portfolio' ? null : tab, false);
          this.render();
        }
      });
    });

    // 8. Add SOL top-up shortcut
    this.mountContainer.querySelector('#btn-wallet-add-sol')?.addEventListener('click', () => {
      this.deposit(100);
    });

    // 9. Go to Tournaments link
    this.mountContainer.querySelector('#wallet-goto-tournaments')?.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo(ROUTES.tournament());
    });

    // 10. Individual Token Vault buttons
    this.mountContainer.querySelectorAll('.wallet-token-vault-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const ticker = btn.getAttribute('data-ticker') || 'Token';
        SoundFx.playPop();
        this.showToast(`🛡️ ${ticker} is secured in your studio vault.`);
      });
    });
  }
}
