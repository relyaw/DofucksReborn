import React from 'react';

class Spell extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failedIcon: null };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.iconId !== this.props.iconId || prevProps.assetsUrl !== this.props.assetsUrl) {
      if (this.state.failedIcon !== null) {
        this.setState({ failedIcon: null });
      }
    }
  }

  onClick() {
    this.props.onSelectSpell(this.props.spellId, !this.props.selected);
  }

  render() {
    const rawBase = this.props.assetsUrl || "https://ankama.com";
    const cdnBase = rawBase.replace(/^http:\/\//i, "https://").replace(/\/$/, "");
    const { spellId, iconId, selected, order } = this.props;
    const label = this.props.label || (spellId == null ? "Hechizo sin identificador" : `Hechizo #${spellId}`);
    const hasIcon = iconId != null && String(iconId).trim() !== "";
    const imageFailed = hasIcon && this.state.failedIcon === iconId;
    const title = !hasIcon ? `${label} · Sin icono` :
      imageFailed ? `${label} · No se pudo cargar la imagen` :
      order ? `${label} (Prioridad #${order})` : label;

    return (
      <button type="button" aria-pressed={selected} aria-label={title}
        style={{ minWidth: 0, padding: 0, background: "transparent", border: 0, borderRadius: 7, cursor: "pointer", outlineOffset: -2, outline: selected ? "2px solid #38bfa7" : undefined }}
        title={title}
        onClick={event => { event.stopPropagation(); this.onClick(); }}
      >
        <div className="spell-container" style={{ aspectRatio: "1 / 1", display: "grid", placeItems: "center", position: "relative" }}>
          {hasIcon && !imageFailed ? (
            <img
              className="spell-img"
              alt={label}
              style={{
                filter: selected ? "none" : "brightness(50%)",
                width: "100%",
                height: "100%",
                pointerEvents: "none"
              }}
              src={`${cdnBase}/gfx/spells/sort_${encodeURIComponent(iconId)}.png`}
              onError={() => this.setState({ failedIcon: iconId })}
            />
          ) : (
            <span aria-label={title} style={{
              display: "grid", placeItems: "center", width: "100%", height: "100%",
              boxSizing: "border-box", border: "1px solid white", borderRadius: "4px",
              background: selected ? "#145968" : "#e8edf1", color: selected ? "#fff" : "#364755",
              fontSize: "10px", overflowWrap: "anywhere", pointerEvents: "none"
            }}>
              {spellId == null ? "?" : `#${spellId}`}
            </span>
          )}

          {selected && order != null && (
            <span style={{
              position: "absolute",
              bottom: "2px",
              right: "2px",
              background: "#38bfa7",
              color: "#071b20",
              fontSize: "10px",
              fontWeight: "bold",
              lineHeight: "1",
              padding: "2px 4px",
              borderRadius: "3px",
              boxShadow: "0 1px 2px rgba(0,0,0,0.6)",
              pointerEvents: "none"
            }}>
              {order}
            </span>
          )}
        </div>
      </button>
    );
  }
}

export default Spell;
