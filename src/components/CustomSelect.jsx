import React, { useState, useRef, useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import './CustomSelect.css';

const CustomSelect = ({ id, value, onChange, options = [], placeholder = "Select...", disabled = false, style = {} }) => {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({});
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuContainer, setMenuContainer] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  const selectedIndex = options.findIndex(option => option.value === value);
  const current = options[selectedIndex];
  const expanded = open && !disabled;

  // Close on outside click or scroll
  useEffect(() => {
    if (!expanded) return;
    const handler = (e) => {
      if (
        triggerRef.current && !triggerRef.current.contains(e.target) &&
        menuRef.current && !menuRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const scrollHandler = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    window.addEventListener('scroll', scrollHandler, true);
    window.addEventListener('resize', scrollHandler);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('scroll', scrollHandler, true);
      window.removeEventListener('resize', scrollHandler);
    };
  }, [expanded]);

  useEffect(() => {
    if (!expanded || activeIndex < 0 || !menuRef.current) return;
    const menu = menuRef.current;
    const option = menu.children[activeIndex];
    if (!option) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < menu.scrollTop) menu.scrollTop = top;
    if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
  }, [activeIndex, expanded]);

  const openMenu = index => {
    const trigger = triggerRef.current;
    const rect = trigger.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const openAbove = below < 250 && above > below;
    setMenuPos({
      position: 'fixed',
      ...(openAbove ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      left: rect.left,
      width: rect.width,
      maxHeight: Math.min(250, Math.max(48, openAbove ? above : below)),
    });
    setMenuContainer(trigger.closest('dialog') || document.body);
    setActiveIndex(index);
    setOpen(true);
  };

  const handleSelect = (opt) => {
    setOpen(false);
    if (opt.value !== value) onChange(opt.value);
  };

  const handleKeyDown = event => {
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    const lastIndex = options.length - 1;
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && lastIndex >= 0) {
      event.preventDefault();
      const previous = event.key === 'ArrowUp';
      const edge = event.key === 'Home' ? 0 : event.key === 'End' ? lastIndex : null;
      if (!expanded) openMenu(edge ?? (selectedIndex >= 0 ? selectedIndex : previous ? lastIndex : 0));
      else setActiveIndex(index => edge ?? Math.max(0, Math.min(lastIndex, index + (previous ? -1 : 1))));
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && expanded && options[activeIndex]) {
      event.preventDefault();
      handleSelect(options[activeIndex]);
    }
  };

  const menu = expanded ? (
    <div
      ref={menuRef}
      className="custom-select-menu"
      id={menuId}
      style={menuPos}
      role="listbox"
    >
      {options.map((opt, index) => (
        <div
          key={opt.value}
          id={menuId + '-' + index}
          role="option"
          aria-selected={opt.value === value}
          className={`custom-select-option ${opt.value === value ? 'selected' : ''} ${index === activeIndex ? 'active' : ''}`}
          onMouseDown={event => event.preventDefault()}
          onClick={() => handleSelect(opt)}
        >
          <span className="custom-select-label">{opt.label}</span>
          {opt.value === value && (
            <svg className="custom-select-check" width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M2.5 7L5.5 10L11.5 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </div>
      ))}
      {options.length === 0 && (
        <div className="custom-select-empty">No options available</div>
      )}
    </div>
  ) : null;

  return (
    <div className="custom-select-wrapper" style={{ ...style, position: "relative" }}>
      <button
        type="button"
        id={id}
        ref={triggerRef}
        className={`custom-select-trigger ${expanded ? 'open' : ''} ${disabled ? 'disabled' : ''}`} style={{ backgroundColor: "#ffffff", color: "#1e293b", borderColor: "#cbd5e1" }}
        onClick={() => expanded ? setOpen(false) : openMenu(Math.max(selectedIndex, 0))}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={expanded}
        aria-controls={expanded ? menuId : undefined}
        aria-activedescendant={expanded && options[activeIndex] ? menuId + '-' + activeIndex : undefined}
      >
        <span className={`custom-select-trigger-label ${!current ? 'placeholder' : ''}`}>
          {current ? current.label : placeholder}
        </span>
        <svg className={`custom-select-chevron ${expanded ? 'up' : ''}`} width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {menu && menuContainer && createPortal(menu, menuContainer)}
    </div>
  );
};

export default CustomSelect;
