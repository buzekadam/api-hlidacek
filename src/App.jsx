import React, { useState, useEffect } from 'react';

const API_BASE = "https://crm.skch.cz/ajax0/procedure.php";

// --- 1. KOMPONENTA: Indikátor sítě ---
const NetworkStatus = ({ isOnline }) => {
  if (isOnline) return null;
  return (
    <div style={{ backgroundColor: '#ff9800', color: '#fff', textAlign: 'center', fontSize: '0.8rem', padding: '5px', fontWeight: 'bold' }}>
      ⚠️ Jsi offline. Data se ukládají lokálně.
    </div>
  );
};

// --- 2. KOMPONENTA: Počítadlo nápojů ---
const BeverageCounter = ({ label, count, onChange }) => (
  <div style={styles.counterRow}>
    <span>{String(label)}</span>
    <div style={styles.counterControls}>
      <button style={styles.btnMath} onClick={() => onChange(count - 1)} disabled={count <= 0}>-</button>
      <span style={styles.counterValue}>{Number(count) || 0}</span>
      <button style={styles.btnMath} onClick={() => onChange(count + 1)}>+</button>
    </div>
  </div>
);

// --- 3. KOMPONENTA: Uživatelské rozbalovátko (Accordion) ---
const UserAccordion = ({ user, activeTab, isOnline, drinkTypes = [] }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedDrinks, setSelectedDrinks] = useState({});
  const [submitState, setSubmitState] = useState('idle');

  useEffect(() => {
    const initial = {};
    if (Array.isArray(drinkTypes)) {
      drinkTypes.forEach(t => { if (t?.id) initial[t.id] = 0; });
    }
    setSelectedDrinks(initial);
  }, [drinkTypes]);

  const dataToShow = (activeTab === 'daily' ? user?.daily : user?.monthly) || {};

  const handleSubmit = async () => {
    setSubmitState('loading');
    
    if (!isOnline) {
      const offlineQueue = JSON.parse(localStorage.getItem('coffeeQueue') || '[]');
      offlineQueue.push({ userId: user?.id, drinks: selectedDrinks, timestamp: Date.now() });
      localStorage.setItem('coffeeQueue', JSON.stringify(offlineQueue));
      setTimeout(() => setSubmitState('local'), 500);
      return;
    }

    try {
      const response = await fetch(`${API_BASE}?cmd=saveDrinks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          userId: user?.id,
          data: JSON.stringify(selectedDrinks) 
        })
      });

      if (response.ok) {
        setSubmitState('success');
        const reset = {};
        drinkTypes.forEach(t => { if (t?.id) reset[t.id] = 0; });
        setSelectedDrinks(reset);
      } else {
        setSubmitState('error');
      }
    } catch (err) {
      setSubmitState('error');
    }

    setTimeout(() => setSubmitState('idle'), 3000);
  };

  const btnProps = {
    loading: { text: 'Odesílám...', color: '#2196f3' },
    success: { text: 'Uloženo!', color: '#4caf50' },
    error: { text: 'Chyba! Zkusit znovu', color: '#f44336' },
    local: { text: 'Uloženo lokálně', color: '#ff9800' },
    idle: { text: 'Odeslat', color: '#6f4e37' }
  }[submitState] || { text: 'Odeslat', color: '#6f4e37' };

  const hasSomethingSelected = Object.values(selectedDrinks).some(v => v > 0);

  const statsText = Array.isArray(drinkTypes) && drinkTypes.length > 0 
    ? drinkTypes.map(type => {
        const count = dataToShow[type?.id] || 0;
        return `${type?.name || 'Neznámý nápoj'}: ${count}`;
      }).join(' | ')
    : "Zatím žádná data";

  return (
    <div style={styles.accordion}>
      <div style={styles.accordionHeader} onClick={() => setIsOpen(!isOpen)}>
        <strong style={{ color: '#000' }}>{String(user?.name || 'Neznámé jméno')}</strong>
        <span>{isOpen ? '▲' : '▼'}</span>
      </div>
      
      {isOpen && (
        <div style={styles.accordionBody}>
          <div style={styles.stats}>
            <p>Vypito (celkem {activeTab === 'daily' ? 'dnes' : 'tento měsíc'}):</p>
            <span>{statsText}</span>
          </div>

          <div style={styles.addSection}>
            <h4>Přidat kávu:</h4>
            
            {(drinkTypes || []).map((type, index) => {
              const safeId = type?.id || `drink-${index}`;
              return (
                <BeverageCounter 
                  key={safeId} 
                  label={type?.name || `Nápoj ${index + 1}`} 
                  count={selectedDrinks[safeId] || 0} 
                  onChange={(val) => setSelectedDrinks({...selectedDrinks, [safeId]: val})} 
                />
              );
            })}
            
            {(hasSomethingSelected || submitState !== 'idle') && (
              <button style={{ ...styles.submitBtn, backgroundColor: btnProps.color }} onClick={handleSubmit} disabled={submitState === 'loading'}>
                {btnProps.text}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// --- HLAVNÍ APLIKACE ---
const App = () => {
  const [activeTab, setActiveTab] = useState('daily');
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  
  const [users, setUsers] = useState([]); 
  const [drinkTypes, setDrinkTypes] = useState([]); 
  const [loadingMsg, setLoadingMsg] = useState("Načítám data ze serveru...");

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const fetchRealData = async () => {
      try {
        // 1. Získáme seznam všech káv (opravené, super chytré hledání názvu)
        const resTypes = await fetch(`${API_BASE}?cmd=getTypesList`);
        const typesData = await resTypes.json();
        
        console.log("SUROVÁ DATA Z API (Kávy):", typesData); // Výpis pro ladění
        
        let formattedTypes = [];
        if (Array.isArray(typesData)) {
            formattedTypes = typesData.map((item, idx) => {
                let coffeeName = `Káva ${idx + 1}`;
                if (typeof item === 'string') coffeeName = item;
                else if (typeof item === 'object' && item !== null) {
                    // Tady to zkouší všechny možné varianty, co tě napadnou
                    coffeeName = item.nazev || item.name || item.druh || item.type || item.label || item.title || String(Object.values(item)[1] || Object.values(item)[0]) || coffeeName;
                }
                return { id: item?.id || idx, name: coffeeName };
            });
        } else if (typeof typesData === 'object' && typesData !== null) {
            formattedTypes = Object.entries(typesData).map(([id, val]) => {
                let coffeeName = `Káva ${id}`;
                if (typeof val === 'string') coffeeName = val;
                else if (typeof val === 'object' && val !== null) {
                    coffeeName = val.nazev || val.name || val.druh || val.type || val.label || val.title || String(Object.values(val)[1] || Object.values(val)[0]) || coffeeName;
                }
                return { id: id, name: coffeeName };
            });
        }
        setDrinkTypes(formattedTypes);

        // 2. Získáme seznam lidí
        const resPeople = await fetch(`${API_BASE}?cmd=getPeopleList`);
        const peopleData = await resPeople.json();
        
        let formattedUsers = [];
        if (Array.isArray(peopleData)) {
          formattedUsers = peopleData.map((person, index) => ({
            id: person?.id || person?.ID || index,
            name: typeof person === 'object' ? (person?.jmeno || person?.name || person?.Name || person?.nazev || "Neznámé jméno") : String(person),
            daily: {}, monthly: {}
          }));
        } else if (typeof peopleData === 'object' && peopleData !== null) {
          formattedUsers = Object.entries(peopleData).map(([key, val]) => ({
            id: key,
            name: typeof val === 'object' ? (val?.jmeno || val?.name || val?.nazev || "Neznámé jméno") : String(val),
            daily: {}, monthly: {}
          }));
        }

        setUsers(formattedUsers);
        setLoadingMsg(null); 
        
      } catch (err) {
        setLoadingMsg("Nepodařilo se připojit k API. Zkus to později.");
      }
    };

    fetchRealData();
  }, []);

  let totalDrinks = 0;
  (users || []).forEach(u => {
      (drinkTypes || []).forEach(t => {
          totalDrinks += (activeTab === 'daily' ? (u?.daily?.[t?.id] || 0) : (u?.monthly?.[t?.id] || 0));
      });
  });

  return (
    <div style={styles.appContainer}>
      <NetworkStatus isOnline={isOnline} />
      
      <header style={styles.header}>
        <h2>☕ Aplikace Kafíčko</h2>
      </header>

      <div style={styles.tabs}>
        <button style={{ ...styles.tab, ...(activeTab === 'daily' ? styles.activeTab : {}) }} onClick={() => setActiveTab('daily')}>Denní přehled</button>
        <button style={{ ...styles.tab, ...(activeTab === 'monthly' ? styles.activeTab : {}) }} onClick={() => setActiveTab('monthly')}>Měsíční přehled</button>
      </div>

      <div style={styles.userList}>
        {loadingMsg ? (
           <p style={{textAlign: 'center', padding: '20px', color: '#666'}}>{loadingMsg}</p>
        ) : (
          (users || []).map((user, idx) => (
            <UserAccordion key={user?.id || idx} user={user} activeTab={activeTab} isOnline={isOnline} drinkTypes={drinkTypes} />
          ))
        )}
      </div>

      <div style={styles.totalsCard}>
        <h3>Celkový přehled ({activeTab === 'daily' ? 'Dnes' : 'Měsíc'})</h3>
        <p>Vypito všech nápojů: <strong>{totalDrinks}</strong></p>
      </div>
    </div>
  );
};

// --- STYLY ---
const styles = {
  appContainer: { fontFamily: 'Arial, sans-serif', maxWidth: '600px', margin: '0 auto', backgroundColor: '#f0f2f5', minHeight: '100vh', display: 'flex', flexDirection: 'column' },
  header: { backgroundColor: '#4a3b32', color: 'white', padding: '15px', textAlign: 'center', margin: 0 },
  tabs: { display: 'flex', width: '100%', backgroundColor: '#fff', borderBottom: '2px solid #ddd' },
  tab: { flex: 1, padding: '15px', border: 'none', backgroundColor: 'transparent', fontSize: '1rem', cursor: 'pointer', color: '#666' },
  activeTab: { borderBottom: '3px solid #6f4e37', color: '#6f4e37', fontWeight: 'bold' },
  userList: { padding: '10px', flex: 1 },
  accordion: { backgroundColor: '#fff', borderRadius: '8px', marginBottom: '10px', overflow: 'hidden', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' },
  accordionHeader: { padding: '15px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', backgroundColor: '#fafafa', borderBottom: '1px solid #eee' },
  accordionBody: { padding: '15px' },
  stats: { fontSize: '0.9rem', color: '#555', marginBottom: '15px', paddingBottom: '10px', borderBottom: '1px dashed #ddd' },
  addSection: { display: 'flex', flexDirection: 'column', gap: '10px' },
  counterRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#f9f9f9', padding: '8px', borderRadius: '5px' },
  counterControls: { display: 'flex', alignItems: 'center', gap: '15px' },
  btnMath: { width: '35px', height: '35px', borderRadius: '50%', border: '1px solid #ccc', backgroundColor: '#fff', color: '#000', fontSize: '1.5rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 0 },
  counterValue: { fontSize: '1.1rem', fontWeight: 'bold', minWidth: '20px', textAlign: 'center' },
  submitBtn: { padding: '12px', color: 'white', border: 'none', borderRadius: '6px', fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer', marginTop: '10px', transition: 'background-color 0.3s' },
  totalsCard: { backgroundColor: '#4a3b32', color: 'white', padding: '20px', margin: '10px', borderRadius: '8px', textAlign: 'center', marginTop: 'auto' }
};

export default App;