import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';
export const alt = 'DreamBees Studio Web3 Wallet & Treasury';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '60px 80px',
          background: 'linear-gradient(135deg, #040d12 0%, #061e1a 50%, #030712 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
          position: 'relative',
        }}
      >
        {/* Glow */}
        <div
          style={{
            position: 'absolute',
            top: '-20%',
            right: '-10%',
            width: '600px',
            height: '600px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(16,185,129,0.25) 0%, transparent 70%)',
          }}
        />

        {/* Top Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span style={{ fontSize: '32px' }}>👛</span>
            <span style={{ fontSize: '24px', fontWeight: 800, color: '#34d399' }}>
              DreamBees Studio Web3 Treasury
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              padding: '6px 16px',
              borderRadius: '999px',
              background: 'rgba(16,185,129,0.15)',
              border: '1px solid rgba(16,185,129,0.3)',
              fontSize: '15px',
              color: '#6ee7b7',
              fontWeight: 800,
            }}
          >
            <span>● SOLANA NETWORK • PHANTOM</span>
          </div>
        </div>

        {/* Center Vault Metrics */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative' }}>
          <div
            style={{
              display: 'flex',
              fontSize: '60px',
              fontWeight: 900,
              letterSpacing: '-0.03em',
              lineHeight: 1.1,
              color: '#ffffff',
            }}
          >
            <span>Studio Web3 Wallet & Treasury</span>
          </div>
          <div style={{ display: 'flex', fontSize: '22px', color: '#cbd5e1', maxWidth: '900px' }}>
            <span>
              Decentralized treasury vault, creator royalties, bonding curve liquidity, and instant SPL asset settlements.
            </span>
          </div>

          {/* Balance Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '24px',
              marginTop: '8px',
              padding: '16px 28px',
              borderRadius: '16px',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '13px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Total Treasury Value</span>
              <span style={{ fontSize: '36px', fontWeight: 900, color: '#34d399' }}>$2,450.00 USD</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '24px' }}>
              <span style={{ fontSize: '13px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>SOL Reserves</span>
              <span style={{ fontSize: '36px', fontWeight: 900, color: '#f8fafc' }}>14.82 SOL</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '24px' }}>
              <span style={{ fontSize: '13px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>Staking APY</span>
              <span style={{ fontSize: '36px', fontWeight: 900, color: '#fbbf24' }}>12.4% APY</span>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
            paddingTop: '24px',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            fontSize: '18px',
            color: '#94a3b8',
          }}
        >
          <span>🔒 Multi-Sig Protected Non-Custodial Smart Contract</span>
          <span>dreambeesai.com/wallet</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
