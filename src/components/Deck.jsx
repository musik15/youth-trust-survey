// The glowing gradient card. Soft layers behind it show how many steps are still ahead.
export default function Deck({ tab, layers = 2, children }) {
  return (
    <div className="deck" data-layers={layers}>
      {tab}
      <div className="deck-stack">
        <div className="deck-layer l2" aria-hidden="true" />
        <div className="deck-layer l1" aria-hidden="true" />
        <div className="deck-card">{children}</div>
      </div>
    </div>
  );
}
