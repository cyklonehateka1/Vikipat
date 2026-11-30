import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { AnimatedPrice } from '../components/Motion';
import { Stepper } from '../components/Primitives';
import { ArtworkStep } from '../components/print/ArtworkStep';
import { ArtworkState } from '../components/print/types';
import { useToast } from '../components/Toast';
import { useOrder } from '../order';
import { cedisFromPesewas } from '../lib/format';
import { PULLUP_LEVELS, PULLUP_MATERIALS, usePullUps } from '../lib/usePullUps';
import { useTitle } from '../lib/useTitle';
import { site } from '../site';
import '../styles/pages/print.css';

const isLink = (value: string) => /^https?:\/\/\S+$/i.test(value.trim());

/** /print/pull-up: pick a pull-up banner from the price list and add it to the cart. */
export default function PullUp() {
  useTitle(`Pull-up banners | ${site.fullName}`);
  const navigate = useNavigate();
  const { show } = useToast();
  const { addCustomJob } = useOrder();
  const { prices, state } = usePullUps();
  const [material, setMaterial] = useState<string>('');
  const [level, setLevel] = useState<string>('');
  const [sizeCm, setSizeCm] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [artwork, setArtwork] = useState<ArtworkState>({ option: 'later', url: '', name: '', link: '', notes: '' });

  const materials = useMemo(() => [...new Set(prices.map((p) => p.material))], [prices]);
  const levels = useMemo(() => {
    const found = new Set(prices.filter((p) => p.material === material).map((p) => p.level));
    return (Object.keys(PULLUP_LEVELS) as (keyof typeof PULLUP_LEVELS)[]).filter((l) => found.has(l));
  }, [prices, material]);
  const sizes = useMemo(() => prices.filter((p) => p.material === material && p.level === level), [prices, material, level]);
  const chosen = sizes.find((p) => p.sizeCm === sizeCm);
  const totalPesewas = chosen ? chosen.pricePesewas * qty : null;
  const needsArtwork = level === 'print_fix';
  const artworkReady =
    !needsArtwork ||
    artwork.option === 'later' ||
    (artwork.option === 'upload' && Boolean(artwork.url) && !uploading) ||
    (artwork.option === 'link' && isLink(artwork.link));

  const addToCart = () => {
    if (!chosen || !artworkReady || totalPesewas === null) return;
    const name = `Pull-up banner ${chosen.sizeCm} cm, ${PULLUP_MATERIALS[chosen.material]}, ${PULLUP_LEVELS[chosen.level].title.toLowerCase()}`;
    addCustomJob({
      estimate: {
        serviceCode: 'pullup',
        serviceName: name,
        width: chosen.sizeCm,
        height: 0,
        unit: 'in',
        quantity: qty,
        areaPerPieceSqFt: 0,
        totalAreaSqFt: 0,
        ratePesewasPerSqFt: 0,
        basePesewas: totalPesewas,
        designFeePesewas: 0,
        totalPesewas,
        requiresReview: false,
        reviewReasons: [],
        designMessage: null,
      },
      pullup: { material: chosen.material, level: chosen.level, sizeCm: chosen.sizeCm },
      artworkOption: needsArtwork ? artwork.option : 'later',
      artworkUrl: needsArtwork && artwork.option === 'upload' ? artwork.url || undefined : undefined,
      artworkName: needsArtwork && artwork.option === 'upload' ? artwork.name || undefined : undefined,
      artworkLink: needsArtwork && artwork.option === 'link' ? artwork.link.trim() : undefined,
    });
    show('Pull-up banner added to your cart');
    navigate('/cart');
  };

  const note = chosen ? `${qty} × ${cedisFromPesewas(chosen.pricePesewas)}` : 'Choose a size';
  const addButton = (
    <button type="button" className="btn print-next" disabled={!chosen || !artworkReady} onClick={addToCart}>
      <Plus aria-hidden="true" />
      Add to cart
    </button>
  );

  const aside = (
    <aside className="print-aside" aria-label="Your order">
      <p className="print-aside-kicker">Your order</p>
      {chosen && (
        <dl className="print-aside-lines">
          <div>
            <dt>Banner</dt>
            <dd>Pull-up, {chosen.sizeCm} cm wide</dd>
          </div>
          <div>
            <dt>Material</dt>
            <dd>{PULLUP_MATERIALS[chosen.material]}</dd>
          </div>
          <div>
            <dt>We do</dt>
            <dd>{PULLUP_LEVELS[chosen.level].title}</dd>
          </div>
          <div>
            <dt>Quantity</dt>
            <dd>{qty}</dd>
          </div>
        </dl>
      )}
      <div className="print-aside-total">
        {totalPesewas !== null ? <AnimatedPrice value={totalPesewas / 100} className="price print-aside-price" /> : <span className="price print-aside-price">GH₵—</span>}
        <span className="print-aside-note">{note}</span>
      </div>
      <div className="print-aside-actions">{addButton}</div>
    </aside>
  );

  const bar = (
    <div className="print-bar">
      <div className="print-bar-price">
        <span className="action-bar-figure" aria-live="polite">
          {totalPesewas !== null ? <AnimatedPrice value={totalPesewas / 100} className="price-big" /> : <span className="price price-big">GH₵—</span>}
          <span className="action-bar-note">{note}</span>
        </span>
      </div>
      {addButton}
    </div>
  );

  return (
    <AppShell title="Pull-up banners" back="/print" footer={false} bar={bar} barPhoneOnly tabs={false}>
      <div className="container print-layout">
        <div className="print-main">
          <div className="print-step print-size print-flow">
            <header className="print-head">
              <h1>Pull-up banners</h1>
              <p>Pick the material, what you want us to do, and the size. The price is fixed.</p>
            </header>

            {state === 'loading' && <p className="field-hint" role="status">Loading prices</p>}
            {state === 'error' && <p className="field-hint" role="alert">Pull-up prices are not available right now. Please try again shortly or contact us.</p>}

            {materials.length > 0 && (
              <fieldset className="print-fieldset print-group">
                <legend className="print-group-title">Material</legend>
                <div className="print-presets">
                  {materials.map((m) => (
                    <label className="print-preset" key={m}>
                      <input type="radio" name="pullup-material" checked={material === m} onChange={() => { setMaterial(m); setLevel(''); setSizeCm(null); }} />
                      <span className="print-preset-name">{PULLUP_MATERIALS[m]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {material && (
              <fieldset className="print-fieldset print-group">
                <legend className="print-group-title">What we do</legend>
                <div className="opt-list">
                  {levels.map((l) => (
                    <label className="opt" key={l}>
                      <input type="radio" name="pullup-level" className="opt-input" checked={level === l} onChange={() => { setLevel(l); setSizeCm(null); }} />
                      <span className="opt-body">
                        <span className="opt-title">{PULLUP_LEVELS[l].title}</span>
                        <span className="opt-note">{PULLUP_LEVELS[l].note}</span>
                      </span>
                      <span className="opt-radio" aria-hidden="true" />
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {level && (
              <fieldset className="print-fieldset print-group">
                <legend className="print-group-title">Size</legend>
                <div className="print-presets">
                  {sizes.map((p) => (
                    <label className="print-preset" key={p.sizeCm}>
                      <input type="radio" name="pullup-size" checked={sizeCm === p.sizeCm} onChange={() => setSizeCm(p.sizeCm)} />
                      <span className="print-preset-name">{p.sizeCm} cm wide</span>
                      <span className="print-preset-dims">{cedisFromPesewas(p.pricePesewas)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {chosen && (
              <div className="print-qty">
                <span className="print-qty-label">How many</span>
                <Stepper value={qty} max={500} label="banners" onStep={(d) => setQty((q) => Math.min(500, Math.max(1, q + d)))} onSet={(v) => setQty(Math.min(500, v))} />
              </div>
            )}

            {chosen && needsArtwork && (
              <ArtworkStep
                embedded
                allowDesign={false}
                artwork={artwork}
                setArtwork={setArtwork}
                onUploading={setUploading}
                designFromPesewas={null}
                summary=""
                onEditSize={() => undefined}
                linkError={artwork.option === 'link' && artwork.link.trim() !== '' && !isLink(artwork.link)}
              />
            )}
          </div>
        </div>
        {aside}
      </div>
    </AppShell>
  );
}
