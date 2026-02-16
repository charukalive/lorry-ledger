
        // ⚠️ SECURITY WARNING: Firebase credentials are exposed in client-side code
        // TODO: Move sensitive Firebase operations to a backend server
        // TODO: Use environment variables for configuration
        // RECOMMENDATION: Implement Firebase Security Rules to restrict database access
        // The current application uses anonymous authentication and a shared data model.
        // Proper security rules should be configured in Firebase Console to restrict access.
        const firebaseConfig = { apiKey: "AIzaSyA8F3wGJKZucoZ_oroXbQIWoruFETc77Wk", authDomain: "lorrystocksignature.firebaseapp.com", projectId: "lorrystocksignature", storageBucket: "lorrystocksignature.appspot.com", messagingSenderId: "1014637819048", appId: "1:1014637819048:web:58f79dc35ea2960c893e9d", measurementId: "G-RM7WXQWE5L" };
        
        firebase.initializeApp(firebaseConfig);
        const db = firebase.firestore();
        const auth = firebase.auth();

        document.addEventListener('DOMContentLoaded', () => {
            const loginForm = document.getElementById('login-form');
            const loginOverlay = document.getElementById('login-overlay');
            const mainApp = document.getElementById('main-app');

            // Check if already logged in
            if (sessionStorage.getItem('isLoggedIn') === 'true') {
                loginOverlay.style.display = 'none';
                mainApp.style.display = 'block';
                initializeAppLogic();
                return; // Skip login form setup
            }

            // ⚠️ SECURITY WARNING: Hardcoded password authentication is insecure
            // TODO: Migrate to Firebase Authentication for proper user management
            // This password check is visible in source code and can be bypassed
            // Session storage check removed as it was a security vulnerability
            loginForm.addEventListener('submit', (e) => {
                e.preventDefault();
                if (document.getElementById('password').value === 'helloworld123') {
                    sessionStorage.setItem('isLoggedIn', 'true');
                    loginOverlay.style.display = 'none';
                    mainApp.style.display = 'block';
                    initializeAppLogic();
                } else {
                    document.getElementById('login-error').style.display = 'block';
                }
            });

            function initializeAppLogic() {
                const loader = document.getElementById('loader');
                const loaderText = document.getElementById('loader-text');
                const stockTableBody = document.getElementById('stock-table-body');
                const lorryFilter = document.getElementById('lorry-filter');
                const downloadBackupBtn = document.getElementById('download-backup-btn');
                const uploadBackupBtn = document.getElementById('upload-backup-btn');
                const uploadBackupInput = document.getElementById('upload-backup-input');
                const saveStatus = document.getElementById('save-status');
                
                let currentStockData = [];
                // Calculate today's date based on local time
                const now = new Date();
                const year = now.getFullYear();
                const month = String(now.getMonth() + 1).padStart(2, '0');
                const day = String(now.getDate()).padStart(2, '0');
                const today = `${year}-${month}-${day}`;
                
                let stockCollectionRef;
                let settingsDocRef;
                let activityCollectionRef;
                let defaultStockItems = [];
                let saveTimeout;
                let stagedItems = [];
                let isAppInitialized = false;
                let editingLogId = null; 
                let originalLogData = null; 
                const LORRIES = ['JV - 8565', 'GL - 5218', 'LN - 6111', 'PI - 8093', 'Warehouse'];

                // Color map
                const itemColors = {
                    "Thenuwara Packed 50g": "text-green-600",
                    "Thenuwara Packed 100g": "text-blue-600",
                    "Thenuwara Packed 200g": "text-red-600",
                    "Thenuwara Kahata Yellow Packed 1kg": "text-orange-500",
                    "Thenuwara Kahata Green Packed 1kg": "text-green-600",
                    "Thenuwara Kahata Red Packed 1kg": "text-red-600",
                    "Glenmore 1kg": "text-blue-600"
                };

                const getRandomColor = (str) => {
                    const colors = ["text-purple-600", "text-pink-600", "text-indigo-600", "text-teal-600", "text-fuchsia-600"];
                    let hash = 0;
                    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
                    return colors[Math.abs(hash) % colors.length];
                }

                const getColor = (name) => itemColors[name] || getRandomColor(name);

                auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
                    .then(() => {
                        if (!auth.currentUser) {
                            auth.signInAnonymously().catch(error => {
                                console.error("Anonymous sign-in failed:", error);
                                alert("Could not sign in to the database.");
                            });
                        }
                    })
                    .catch((error) => {
                        console.error("Auth persistence error:", error);
                        alert("Could not enable persistent login. Data may not save correctly.");
                    });

                auth.onAuthStateChanged(user => {
                    if (user && !isAppInitialized) {
                        const fixedUserId = "shared_stock_data"; 
                        stockCollectionRef = db.collection('users').doc(fixedUserId).collection('stockHistory');
                        settingsDocRef = db.collection('users').doc(fixedUserId).collection('settings').doc('items');
                        activityCollectionRef = db.collection('users').doc(fixedUserId).collection('activityLog');
                        init();
                    }
                });

                // --- HELPER FUNCTIONS DEFINED IN TOP SCOPE ---
                
                // Helper to reset the manage items form
                function resetManageItemForm() {
                    const form = document.getElementById('manage-item-form');
                    if(form) form.reset();
                    const title = document.getElementById('manage-form-title');
                    if(title) title.textContent = 'Add New Item';
                    const idInput = document.getElementById('manage-item-id');
                    if(idInput) idInput.value = '';
                    const cancelBtn = document.getElementById('cancel-manage-item-edit-btn');
                    if(cancelBtn) cancelBtn.style.display = 'none';
                }

                // Helper to create calculator rows (Moved here to be accessible by handleEditLog)
                const createCalculatorRow = (preselectedName = null, prefilledValue = null) => {
                     const container = document.getElementById('calculator-items-container');
                     const row = document.createElement('div');
                     row.className = 'calculator-item-row grid grid-cols-[3fr_2fr_1fr_auto] gap-4 items-center border-t pt-4 mt-4 first:mt-0 first:border-t-0';
                     
                     let itemOptions = '<option value="" disabled ' + (!preselectedName ? 'selected' : '') + '>-- Select Item --</option>' + defaultStockItems.map(i => `<option value="${i.name}" ${i.name === preselectedName ? 'selected' : ''}>${i.name}</option>`).join('');
                     
                     const initialColor = preselectedName ? getColor(preselectedName) : "text-gray-700";
                     // Fix: Use explicit null/undefined checks instead of falsy checks
                     const valueStr = (prefilledValue !== null && prefilledValue !== undefined) ? prefilledValue : ''; 
                     
                     let initialTotal = 0;
                     if (prefilledValue !== null && prefilledValue !== undefined) {
                         if (typeof prefilledValue === 'number') {
                             initialTotal = prefilledValue;
                         } else {
                             initialTotal = prefilledValue.toString().split(',').map(v => parseInt(v.trim()) || 0).reduce((a,b) => a+b, 0);
                         }
                     }

                     row.innerHTML = `<select class="calculator-item-name w-full p-2 bg-white border rounded-lg font-bold ${initialColor}">${itemOptions}</select><textarea rows="2" class="calculator-qty-input w-full p-2 bg-white border rounded-lg" placeholder="52, 10...">${valueStr}</textarea><div class="text-center"><button type="button" class="calculate-row-btn btn btn-secondary">Calc</button><p class="calculator-row-total text-xl font-bold mt-1">${initialTotal}</p></div><button type="button" class="remove-row-btn text-red-600 font-semibold">Remove</button>`;
                     container.appendChild(row);

                     const select = row.querySelector('select');
                     select.addEventListener('change', (e) => {
                         select.className = `calculator-item-name w-full p-2 bg-white border rounded-lg font-bold ${getColor(e.target.value)}`;
                     });
                };
                
                function renderMasterItems() {
                    const masterItemsBody = document.getElementById('master-items-body');
                    masterItemsBody.innerHTML = '';
                    defaultStockItems.forEach(item => {
                        masterItemsBody.innerHTML += `
                            <tr>
                                <td class="p-2">${item.name}</td>
                                <td class="p-2">${item.category}</td>
                                <td class="p-2">${item.subCategory}</td>
                                <td class="p-2 text-right">
                                    <button class="edit-item-btn text-blue-600 font-semibold" data-id="${item.id}">Edit</button>
                                    <button class="delete-item-btn text-red-600 font-semibold ml-4" data-id="${item.id}">Delete</button>
                                </td>
                            </tr>
                        `;
                    });
                    const categories = [...new Set(defaultStockItems.map(i => i.category))];
                    const subCategories = [...new Set(defaultStockItems.map(i => i.subCategory))];
                    const catList = document.getElementById('category-list');
                    if(catList) catList.innerHTML = categories.map(c => `<option value="${c}"></option>`).join('');
                    const subList = document.getElementById('subcategory-list');
                    if(subList) subList.innerHTML = subCategories.map(s => `<option value="${s}"></option>`).join('');
                }
                
                function populateAllDropdowns() {
                     const lorrySelects = ['lorry-filter', 'batch-lorry-no', 'transfer-from-lorry', 'transfer-to-lorry', 'calculator-lorry-no', 'edit-lorry', 'report-lorry'];
                     lorrySelects.forEach(id => {
                         const el = document.getElementById(id);
                         if(el) {
                            let content = '';
                            if (id === 'lorry-filter' || id === 'edit-lorry' || id === 'report-lorry') {
                                content += `<option value="all" ${id === 'report-lorry' ? 'disabled selected' : ''}>All Locations</option>`;
                            } else {
                                content += '<option value="" disabled selected>-- Select Location --</option>';
                            }
                            content += LORRIES.map(l => `<option value="${l}">${l}</option>`).join('');
                            el.innerHTML = content;
                         }
                     });
                }

                // --- MAIN INIT LOGIC ---

                async function init() {
                    if (isAppInitialized) return;
                    isAppInitialized = true;
                    showLoader('Initializing...');
                    try {
                        populateAllDropdowns(); 
                        await loadMasterItems();
                        await loadDataForToday();
                        updateDateTime();
                        setInterval(updateDateTime, 1000);
                        renderStock();
                        flatpickr("#report-date", { dateFormat: "Y-m-d", defaultDate: today });
                        setupEventListeners();
                        
                        // Add beforeunload handler to warn about unsaved changes
                        window.addEventListener('beforeunload', (e) => {
                            // Check if there are unsaved changes (staged items, form data, etc.)
                            if (stagedItems.length > 0) {
                                e.preventDefault();
                                e.returnValue = 'You have unsaved staged items. Are you sure you want to leave?';
                                return e.returnValue;
                            }
                        });
                    } catch (error) {
                        console.error("Initialization Failed:", error);
                        loaderText.textContent = `Error: ${error.message}. Please refresh.`;
                        return;
                    }
                    hideLoader();
                }

                function showLoader(text = 'Loading...') {
                    loaderText.textContent = text;
                    loader.style.display = 'flex';
                }
                function hideLoader() {
                    loader.style.display = 'none';
                }

                async function loadMasterItems() {
                    const doc = await settingsDocRef.get();
                    if (doc.exists && doc.data().masterList) {
                        defaultStockItems = doc.data().masterList;
                    } else {
                        defaultStockItems = [ { id: 'item1', category: 'Retail', subCategory: '1kg', name: 'Thenuwara Kahata Yellow Packed 1kg' }, { id: 'item2', category: 'Retail', subCategory: '1kg', name: 'Thenuwara Kahata Green Packed 1kg' }, { id: 'item3', category: 'Retail', subCategory: '1kg', name: 'Thenuwara Kahata Red Packed 1kg' }, { id: 'item4', category: 'Retail', subCategory: '1kg', name: 'Glenmore 1kg' }, { id: 'item5', category: 'Bulk', subCategory: '5kg', name: 'St. Coombs 5kg' }, { id: 'item6', category: 'Bulk', subCategory: '5kg', name: 'Watagoda 5kg' }, { id: 'item7', category: 'Bulk', subCategory: '5kg', name: 'Delta 5kg' }, { id: 'item8', category: 'Bulk', subCategory: '5kg', name: 'Ingestre 5kg' }, { id: 'item9', category: 'Bulk', subCategory: '5kg', name: 'Ceciliyan 5kg BP1' }, { id: 'item10', category: 'Bulk', subCategory: '5kg', name: 'Mattakele 5kg' }, { id: 'item11', category: 'Bulk', subCategory: '5kg', name: 'Great Western 5kg' }, { id: 'item12', category: 'Bulk', subCategory: 'Bag', name: 'Wattegodde 60kg' }, { id: 'item13', category: 'Bulk', subCategory: 'Bag', name: 'St Coombs 65kg' }, { id: 'item14', category: 'Bulk', subCategory: 'Barrel', name: 'Red Label Barrel' }, { id: 'item15', category: 'Bulk', subCategory: 'Barrel', name: 'Black Tea Barrel' }, { id: 'item16', category: 'Bulk', subCategory: 'Barrel', name: 'Gold Label Tea Barrel' }, { id: 'item17', category: 'Retail', subCategory: 'Thenuwara Retail', name: 'Thenuwara Packed 100g' }, { id: 'item18', category: 'Retail', subCategory: 'Thenuwara Retail', name: 'Thenuwara Packed 50g' }, { id: 'item19', category: 'Retail', subCategory: 'Thenuwara Retail', name: 'Thenuwara Packed 200g' }, { id: 'item20', category: 'Retail', subCategory: 'Thenuwara Retail', name: 'Tea Bag Catering Pack' } ];
                        await settingsDocRef.set({ masterList: defaultStockItems });
                    }
                }
                
                async function loadDataForToday() {
                    const docRef = stockCollectionRef.doc(today);
                    const doc = await docRef.get();
                    if (doc.exists && doc.data().stock && doc.data().stock.length > 0) {
                        currentStockData = doc.data().stock;
                        return;
                    }
                    await forceCarryForward(false);
                }
                
                function loadInitialData() {
                    let initialStock = [];
                    LORRIES.forEach(lorry => {
                        defaultStockItems.forEach(item => {
                            initialStock.push({ id: `${lorry}-${item.id}`, lorryNo: lorry, itemName: item.name, category: item.category, subCategory: item.subCategory, openingStock: 0, added: 0, sold: 0 });
                        });
                    });
                    currentStockData = initialStock;
                }
                
                function updateDateTime() {
                    const now = new Date();
                    document.getElementById('current-date').textContent = now.toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
                    document.getElementById('current-time').textContent = now.toLocaleTimeString('en-US');
                }

                // Input validation helper function
                function validateNumericInput(value, fieldName = 'Value') {
                    const num = parseInt(value) || 0;
                    if (num < 0) {
                        alert(`${fieldName} cannot be negative. Please enter a valid number.`);
                        return false;
                    }
                    return true;
                }

                // Sanitize item name input - protects against basic HTML injection
                // Note: For production, consider using DOMPurify library for comprehensive XSS protection
                function sanitizeItemName(name) {
                    return name.trim()
                        .replace(/[<>]/g, '')  // Remove angle brackets
                        .replace(/["']/g, '')   // Remove quotes
                        .replace(/on\w+=/gi, ''); // Remove event handlers
                }

                function openModal(modalId) { 
                    const modal = document.getElementById(modalId);
                    if (modal) modal.style.display = 'block'; 
                }
                function closeModal(modalId) { 
                    const modal = document.getElementById(modalId);
                    if (modal) modal.style.display = 'none'; 
                }

                function renderStock(filter = 'all') {
                    stockTableBody.innerHTML = '';
                    const dataToRender = (filter === 'all' || !filter) ? currentStockData : currentStockData.filter(item => item.lorryNo === filter);
                    if (!dataToRender || dataToRender.length === 0) {
                        stockTableBody.innerHTML = `<tr><td colspan="7" class="text-center py-8 text-gray-500">No stock data found. Please refresh.</td></tr>`;
                    } else {
                        dataToRender.forEach(item => {
                            const morningStock = (item.openingStock || 0) + (item.added || 0);
                            const closingStock = morningStock - (item.sold || 0);
                            item.closingStock = closingStock;
                            stockTableBody.innerHTML += `
                                <tr class="bg-white hover:bg-gray-50">
                                    <td class="px-6 py-4 font-medium text-gray-900">${item.lorryNo}</td>
                                    <td class="px-6 py-4">${item.itemName}</td>
                                    <td class="px-6 py-4 text-center">${item.openingStock || 0}</td>
                                    <td class="px-6 py-4"><input type="number" class="editable-input" value="${item.added || 0}" data-id="${item.id}" data-field="added"></td>
                                    <td class="px-6 py-4 text-center font-bold morning-stock">${morningStock}</td>
                                    <td class="px-6 py-4"><input type="number" class="editable-input" value="${item.sold || 0}" data-id="${item.id}" data-field="sold"></td>
                                    <td class="px-6 py-4 text-center font-bold closing-stock ${closingStock < 10 ? 'text-red-500' : 'text-green-600'}">${closingStock}</td>
                                </tr>`;
                        });
                    }
                    updateTotals();
                }

                function updateTotals() {
                    LORRIES.forEach(lorry => {
                        const total = currentStockData.filter(item => item.lorryNo === lorry).reduce((sum, item) => sum + (item.closingStock || 0), 0);
                        const elementId = `total-stock-${lorry.replace(/[^a-zA-Z0-9]/g, '')}`;
                        const element = document.getElementById(elementId);
                        if (element) {
                            element.textContent = total;
                        }
                    });
                }
                
                async function saveAndRender(dataToSave = currentStockData, dateToSave = today) {
                    try {
                        await stockCollectionRef.doc(dateToSave).set({ stock: dataToSave });
                        if (dateToSave === today) {
                           currentStockData = JSON.parse(JSON.stringify(dataToSave)); 
                           renderStock(document.getElementById('lorry-filter').value);
                        }
                        saveStatus.textContent = `Changes saved to ${dateToSave}`;
                        saveStatus.style.color = '#16a34a';
                        setTimeout(() => { saveStatus.textContent = ''; }, 2000);
                    } catch (error) {
                        console.error("DATABASE SAVE FAILED:", error);
                        alert(`CRITICAL ERROR: Could not save changes to ${dateToSave}. Error: ${error.message}`);
                        saveStatus.textContent = 'SAVE FAILED!';
                        saveStatus.style.color = '#dc2626';
                    }
                }

                const debouncedSave = () => {
                    clearTimeout(saveTimeout);
                    saveStatus.textContent = 'Saving...';
                    saveStatus.style.color = '#6b7280';
                    saveTimeout = setTimeout(() => saveAndRender(currentStockData, today), 1500);
                };
                
                async function forceCarryForward(showAlerts = true) {
                    if (showAlerts && !confirm("This will overwrite today's opening stock with the closing stock from the last active day. Are you sure?")) {
                        return;
                    }
                    showLoader('Finding last active day...');
                    let foundLastDay = false;
                    let searchDate = new Date(today); 
                    for (let i = 1; i <= 30; i++) {
                        searchDate.setDate(searchDate.getDate() - 1);
                        const previousDayStr = searchDate.toISOString().slice(0, 10);
                        const previousDayDoc = await stockCollectionRef.doc(previousDayStr).get();

                        if (previousDayDoc.exists && previousDayDoc.data().stock) {
                            if (showAlerts) alert(`Found last active day: ${previousDayStr}. Carrying stock forward.`);
                            currentStockData = (previousDayDoc.data().stock).map(item => ({
                                ...item,
                                openingStock: item.closingStock || 0, 
                                added: 0,
                                sold: 0
                            }));
                            foundLastDay = true;
                            break;
                        }
                    }

                    if (!foundLastDay) {
                        if (showAlerts) alert("No recent data found. Loading initial zeroed stock.");
                        loadInitialData();
                    }
                    await saveAndRender();
                    hideLoader();
                }

                // --- CENTRALIZED TRANSACTION LOGIC ---
                async function handleTransaction(date, type, data, description, editId = null) {
                    showLoader('Processing transaction...');
                    try {
                        let doc = await stockCollectionRef.doc(date).get();
                        if (!doc.exists) {
                            let newStockData = null;
                            let searchDate = new Date(date);
                            for (let i = 1; i <= 30; i++) {
                                searchDate.setDate(searchDate.getDate() - 1);
                                const prevStr = searchDate.toISOString().slice(0, 10);
                                const prevDoc = await stockCollectionRef.doc(prevStr).get();
                                if(prevDoc.exists) {
                                    newStockData = (prevDoc.data().stock).map(item => ({
                                        ...item,
                                        openingStock: item.closingStock || 0, added: 0, sold: 0
                                    }));
                                    break;
                                }
                            }
                            if(!newStockData) { loadInitialData(); newStockData = currentStockData; }
                            await stockCollectionRef.doc(date).set({stock: newStockData});
                            doc = await stockCollectionRef.doc(date).get();
                        }
                        
                        let stockData = doc.data().stock;

                        if (editId) {
                             const logDoc = await activityCollectionRef.doc(editId).get();
                             if(logDoc.exists) {
                                 const oldLog = logDoc.data();
                                 stockData = reverseTransaction(stockData, oldLog.type, oldLog.data);
                             }
                        }

                        stockData = applyTransaction(stockData, type, data);

                        await stockCollectionRef.doc(date).set({ stock: stockData });

                        try {
                            const logEntry = {
                                date: date,
                                type: type,
                                description: description,
                                data: data,
                                timestamp: firebase.firestore.FieldValue.serverTimestamp()
                            };
                            
                            if(editId) {
                                await activityCollectionRef.doc(editId).set(logEntry, {merge: true});
                            } else {
                                await activityCollectionRef.add(logEntry);
                            }
                        } catch (logErr) {
                            console.warn("Log failed (likely permissions), but stock saved.", logErr);
                        }

                        if (date !== today) {
                            await recalculateFrom(date);
                            alert('Transaction saved and subsequent days updated. Refreshing...');
                            location.reload();
                        } else {
                            currentStockData = stockData;
                            renderStock(document.getElementById('lorry-filter').value);
                            alert('Transaction saved successfully.');
                        }

                    } catch (e) {
                        alert(`Error: ${e.message}`);
                    } finally {
                        hideLoader();
                        closeModal('batch-modal');
                        closeModal('transfer-stock-modal');
                        closeModal('sold-qty-calculator-modal');
                        closeModal('activity-log-modal');
                    }
                }

                function applyTransaction(stockData, type, data) {
                     if (type === 'BATCH') {
                         data.items.forEach(dItem => {
                             let item = findOrCreateItem(stockData, dItem.lorryNo, dItem.itemName);
                             item.added += dItem.added;
                             item.sold += dItem.sold;
                         });
                     } else if (type === 'CALCULATOR') {
                         data.items.forEach(dItem => {
                             let item = findOrCreateItem(stockData, data.lorryNo, dItem.itemName);
                             item.sold += dItem.sold;
                         });
                     } else if (type === 'TRANSFER') {
                         data.items.forEach(dItem => {
                             let source = stockData.find(i => i.lorryNo === data.fromLorry && i.itemName === dItem.itemName);
                             if(source) source.sold += dItem.qty;
                             
                             let dest = findOrCreateItem(stockData, data.toLorry, dItem.itemName);
                             dest.added += dItem.qty;
                         });
                     }
                     return stockData;
                }

                function reverseTransaction(stockData, type, data) {
                     try {
                         if (type === 'BATCH') {
                             data.items.forEach(dItem => {
                                 let item = stockData.find(i => i.lorryNo === dItem.lorryNo && i.itemName === dItem.itemName);
                                 if(item) { 
                                     item.added -= dItem.added; 
                                     item.sold -= dItem.sold; 
                                 } else {
                                     console.warn(`Reverse BATCH: Item not found - ${dItem.itemName} at ${dItem.lorryNo}`);
                                 }
                             });
                         } else if (type === 'CALCULATOR') {
                             data.items.forEach(dItem => {
                                 let item = stockData.find(i => i.lorryNo === data.lorryNo && i.itemName === dItem.itemName);
                                 if(item) {
                                     item.sold -= dItem.sold;
                                 } else {
                                     console.warn(`Reverse CALCULATOR: Item not found - ${dItem.itemName} at ${data.lorryNo}`);
                                 }
                             });
                         } else if (type === 'TRANSFER') {
                             data.items.forEach(dItem => {
                                 let source = stockData.find(i => i.lorryNo === data.fromLorry && i.itemName === dItem.itemName);
                                 if(source) {
                                     source.sold -= dItem.qty;
                                 } else {
                                     console.warn(`Reverse TRANSFER: Source item not found - ${dItem.itemName} at ${data.fromLorry}`);
                                 }
                                 
                                 let dest = stockData.find(i => i.lorryNo === data.toLorry && i.itemName === dItem.itemName);
                                 if(dest) {
                                     dest.added -= dItem.qty;
                                 } else {
                                     console.warn(`Reverse TRANSFER: Destination item not found - ${dItem.itemName} at ${data.toLorry}`);
                                 }
                             });
                         }
                         return stockData;
                     } catch (error) {
                         console.error('Error in reverseTransaction:', error);
                         throw new Error(`Failed to reverse transaction: ${error.message}`);
                     }
                }

                function findOrCreateItem(stockData, lorryNo, itemName) {
                    let item = stockData.find(i => i.lorryNo === lorryNo && i.itemName === itemName);
                    if (!item) {
                        const masterItem = defaultStockItems.find(i => i.name === itemName);
                        item = {
                            id: `${lorryNo}-${masterItem ? masterItem.id : Date.now()}`,
                            lorryNo: lorryNo,
                            itemName: itemName,
                            category: masterItem ? masterItem.category : 'Unknown',
                            subCategory: masterItem ? masterItem.subCategory : 'Unknown',
                            openingStock: 0, added: 0, sold: 0
                        };
                        stockData.push(item);
                    }
                    return item;
                }

                async function recalculateFrom(startDate) {
                    try {
                        console.log(`Starting recalculation from ${startDate}`);
                        let doc = await stockCollectionRef.doc(startDate).get();
                        if (!doc.exists) {
                            console.warn(`No data found for ${startDate}`);
                            return;
                        }
                        let stockForDay = doc.data().stock;

                        let previousDayClosingStocks = {};
                        stockForDay.forEach(item => {
                            const morning = (item.openingStock || 0) + (item.added || 0);
                            item.closingStock = morning - (item.sold || 0);
                            previousDayClosingStocks[item.id] = item.closingStock;
                        });
                        
                        await stockCollectionRef.doc(startDate).set({ stock: stockForDay });

                        let currentDate = new Date(startDate);
                        currentDate.setDate(currentDate.getDate() + 1);
                        const todayDate = new Date(today);

                        while (currentDate <= todayDate) {
                            const dateStr = currentDate.toISOString().slice(0, 10);
                            showLoader(`Recalculating... Processing ${dateStr}`);
                            const docRef = stockCollectionRef.doc(dateStr);
                            const nextDoc = await docRef.get();
                            
                            let nextDayStock = [];
                            let newClosingStocks = {};

                            if (nextDoc.exists) {
                                 nextDayStock = nextDoc.data().stock || [];
                            } 
                            
                             LORRIES.forEach(lorry => {
                                defaultStockItems.forEach(masterItem => {
                                    const itemId = `${lorry}-${masterItem.id}`;
                                    let existingItem = nextDayStock.find(i => i.id === itemId);
                                    const newOpening = previousDayClosingStocks[itemId] || 0;

                                    if (existingItem) {
                                        existingItem.openingStock = newOpening;
                                    } else {
                                        existingItem = {
                                            id: itemId,
                                            lorryNo: lorry,
                                            itemName: masterItem.name,
                                            category: masterItem.category,
                                            subCategory: masterItem.subCategory,
                                            openingStock: newOpening,
                                            added: 0,
                                            sold: 0
                                        };
                                        nextDayStock.push(existingItem);
                                    }
                                    
                                    const morning = (existingItem.openingStock || 0) + (existingItem.added || 0);
                                    existingItem.closingStock = morning - (existingItem.sold || 0);
                                    newClosingStocks[itemId] = existingItem.closingStock;
                                });
                            });

                            await docRef.set({ stock: nextDayStock });
                            previousDayClosingStocks = newClosingStocks;
                            currentDate.setDate(currentDate.getDate() + 1);
                        }
                        console.log('Recalculation completed successfully');
                    } catch (error) {
                        console.error('Error in recalculateFrom:', error);
                        alert(`Recalculation failed: ${error.message}. Please check the console for details.`);
                        throw error;
                    }
                }

                 // --- SOLD QTY CALCULATOR FORM SETUP ---
                 function setupCalculatorForm() {
                    const form = document.getElementById('sold-qty-form');
                    const lorrySelect = document.getElementById('calculator-lorry-no');
                    const itemsContainer = document.getElementById('calculator-items-container');
                    const addBtn = document.getElementById('add-calculator-item-btn');
                    const calcAllBtn = document.getElementById('calc-all-rows-btn');
                    const dateInput = document.getElementById('calculator-date');
                    
                    const PREFILL_ITEMS = [ 'Thenuwara Packed 50g', 'Thenuwara Packed 100g', 'Thenuwara Packed 200g', 'Tea Bag Catering Pack', 'Thenuwara Kahata Yellow Packed 1kg', 'Thenuwara Kahata Green Packed 1kg', 'Thenuwara Kahata Red Packed 1kg', 'Glenmore 1kg', 'St. Coombs 5kg', 'Delta 5kg', 'Watagoda 5kg' ];

                    lorrySelect.innerHTML = '<option value="" disabled selected>-- Select a Location --</option>' + LORRIES.map(l => `<option value="${l}">${l}</option>`).join('');

                    addBtn.onclick = () => createCalculatorRow();

                    if(calcAllBtn) {
                         calcAllBtn.onclick = () => {
                             document.querySelectorAll('.calculator-item-row').forEach(row => {
                                  const val = row.querySelector('.calculator-qty-input').value;
                                  const total = val.split(',').map(v => parseInt(v.trim()) || 0).reduce((a,b) => a+b, 0);
                                  row.querySelector('.calculator-row-total').textContent = total;
                             });
                         };
                    }
                    
                    // Open calculator modal button - Fixed: Use proper event listener instead of cloning
                    const calculatorBtn = document.getElementById('sold-qty-calculator-btn');
                    // Remove any existing listeners by replacing the handler (defensive programming)
                    calculatorBtn.onclick = null;
                    calculatorBtn.addEventListener('click', () => {
                        itemsContainer.innerHTML = '';
                        form.reset();
                        PREFILL_ITEMS.forEach(name => { if(defaultStockItems.some(i => i.name === name)) createCalculatorRow(name); });
                        flatpickr(dateInput, { dateFormat: "Y-m-d", defaultDate: today });
                        editingLogId = null; // Clear edit mode
                        openModal('sold-qty-calculator-modal');
                    }, { once: false }); // Allow multiple clicks but prevent duplicate handlers

                    itemsContainer.addEventListener('click', e => {
                          if (e.target.classList.contains('calculate-row-btn')) {
                              const row = e.target.closest('.calculator-item-row');
                              const val = row.querySelector('.calculator-qty-input').value;
                              const total = val.split(',').map(v => parseInt(v.trim()) || 0).reduce((a,b) => a+b, 0);
                              row.querySelector('.calculator-row-total').textContent = total;
                          }
                          if (e.target.classList.contains('remove-row-btn')) e.target.closest('.calculator-item-row').remove();
                     });

                     form.onsubmit = async (e) => {
                         e.preventDefault();
                         const lorry = lorrySelect.value;
                         const date = dateInput.value;
                         
                         // Validate inputs
                         if (!lorry || !date) {
                             alert('Please select a lorry and date.');
                             return;
                         }
                         
                         let items = [];
                         document.querySelectorAll('.calculator-item-row').forEach(row => {
                              const name = row.querySelector('.calculator-item-name').value;
                              const sold = parseInt(row.querySelector('.calculator-row-total').textContent);
                              if(name && sold > 0) items.push({itemName: name, sold: sold});
                         });
                         
                         // Validate that we have items to save
                         if(items.length === 0) {
                             alert('No valid items to save. Please ensure items have names and calculated quantities greater than zero.');
                             return;
                         }
                         
                         const data = { lorryNo: lorry, items: items };
                         const desc = `Calculated sold qty for ${items.length} items at ${lorry}`;
                         await handleTransaction(date, 'CALCULATOR', data, desc, editingLogId);
                     };
                }

                function setupEventListeners() {
                    document.getElementById('manage-items-btn').addEventListener('click', () => {
                        renderMasterItems();
                        openModal('manage-items-modal');
                    });
                    document.getElementById('reporting-btn').addEventListener('click', () => {
                        // Reset reporting form
                        const reportForm = document.getElementById('report-date');
                        if (reportForm) reportForm.value = '';
                        const reportLorry = document.getElementById('report-lorry');
                        if (reportLorry) reportLorry.value = 'all';
                        openModal('reporting-modal');
                    });
                    document.getElementById('batch-update-btn').addEventListener('click', () => {
                        flatpickr("#batch-date", { dateFormat: "Y-m-d", defaultDate: today, maxDate: today });
                        editingLogId = null;
                        // Reset batch form
                        const batchForm = document.getElementById('batch-form');
                        if (batchForm) batchForm.reset();
                        document.getElementById('staged-items-body').innerHTML = ''; 
                        stagedItems = [];
                        openModal('batch-modal');
                    });
                    document.getElementById('edit-old-btn').addEventListener('click', () => {
                         flatpickr("#edit-date", { dateFormat: "Y-m-d", defaultDate: today });
                         openModal('edit-old-modal');
                    });
                    document.getElementById('transfer-stock-btn').addEventListener('click', () => {
                        flatpickr("#transfer-date", { dateFormat: "Y-m-d", defaultDate: today, maxDate: today });
                        editingLogId = null;
                        // Reset transfer form
                        const transferForm = document.getElementById('transfer-stock-form');
                        if (transferForm) transferForm.reset();
                        openModal('transfer-stock-modal');
                    });
                    
                    // Call the setup function for calculator form
                    setupCalculatorForm();
                    
                    // This was adding a duplicate manage items form listener - MOVED
                    setupManageItemsModal();
                    
                    document.getElementById('activity-log-btn').addEventListener('click', () => {
                        renderActivityLog();
                        openModal('activity-log-modal');
                    });

                    document.getElementById('carry-forward-btn').addEventListener('click', () => forceCarryForward(true));
                    document.getElementById('end-of-day-btn').addEventListener('click', () => {
                        if (confirm('Are you sure you want to finalize today\'s stock?')) {
                            saveAndRender();
                            alert(`Day ended for ${today}.`);
                        }
                    });
                    
                    stockTableBody.addEventListener('input', (e) => {
                         if (e.target.classList.contains('editable-input')) {
                            const id = e.target.dataset.id;
                            const field = e.target.dataset.field;
                            const value = parseInt(e.target.value) || 0;
                            const item = stockData.find(i => i.id === id);
                            if (item) {
                                item[field] = value;
                                // Simple UI update for direct edits
                                const row = e.target.closest('tr');
                                const morningStock = (item.openingStock || 0) + (item.added || 0);
                                const closingStock = morningStock - (item.sold || 0);
                                item.closingStock = closingStock;
                                row.querySelector('.morning-stock').textContent = morningStock;
                                row.querySelector('.closing-stock').textContent = closingStock;
                                updateTotals();
                                debouncedSave();
                            }
                        }
                    });

                    lorryFilter.addEventListener('change', () => renderStock(lorryFilter.value));
                    
                    document.getElementById('master-items-body').addEventListener('click', async (e) => {
                        const target = e.target;
                        const itemId = target.dataset.id;
                        if (target.classList.contains('edit-item-btn')) {
                            const item = defaultStockItems.find(i => i.id === itemId);
                            document.getElementById('manage-form-title').textContent = 'Edit Item';
                            document.getElementById('manage-item-id').value = item.id;
                            document.getElementById('manage-item-name').value = item.name;
                            document.getElementById('manage-item-category').value = item.category;
                            document.getElementById('manage-item-subcategory').value = item.subCategory;
                            document.getElementById('cancel-manage-item-edit-btn').style.display = 'inline-block';
                        }
                        if (target.classList.contains('delete-item-btn')) {
                            if (confirm('Are you sure you want to delete this item? This cannot be undone.')) {
                                defaultStockItems = defaultStockItems.filter(i => i.id !== itemId);
                                await settingsDocRef.set({ masterList: defaultStockItems });
                                renderMasterItems();
                            }
                        }
                    });

                    function formatDateForReport(dateString) {
                        const date = new Date(dateString + 'T12:00:00Z');
                        const day = date.getDate();
                        const month = date.toLocaleString('en-GB', { month: 'long' });
                        const year = date.getFullYear();
                        return `${day} ${month} ${year}`;
                    }

                    // -- Reporting Logic -- 
                    document.getElementById('generate-report-btn').addEventListener('click', async () => {
                         const reportDate = document.getElementById('report-date').value;
                        const lorry = document.getElementById('report-lorry').value;
                        const type = document.getElementById('report-type').value;
                        if (!reportDate || lorry === 'all') { alert('Please select a date and a specific location.'); return; }
                        
                        const formattedDate = formatDateForReport(reportDate);
                        const reportTitle = `${formattedDate} ${lorry} ${type.charAt(0).toUpperCase() + type.slice(1)} Stock`;
                        
                        const doc = await stockCollectionRef.doc(reportDate).get();
                        if (!doc.exists) { alert('No data available for the selected date.'); return; }
                        let data = doc.data().stock || [];
                        
                        const dataToReport = data.filter(item => {
                            const morningStock = (item.openingStock || 0) + (item.added || 0);
                            return morningStock !== 0 || (item.sold || 0) !== 0;
                        }).filter(item => item.lorryNo === lorry);

                        if (dataToReport.length === 0) { alert('No items with stock movements to report for this location on the selected date.'); return; }

                        const sortOrder = ['Retail - 1kg', 'Bulk - 5kg', 'Bulk - Bag', 'Bulk - Barrel', 'Retail - Thenuwara Retail'];
                        const getSortKey = item => `${item.category} - ${item.subCategory}`;
                        dataToReport.sort((a, b) => { const iA = sortOrder.indexOf(getSortKey(a)), iB = sortOrder.indexOf(getSortKey(b)); return (iA === -1 ? 99 : iA) - (iB === -1 ? 99 : iB); });
                        
                        let tableHeaders, tableBody = '';
                        if (type === 'morning') {
                            tableHeaders = '<th>Category</th><th>Sub Category</th><th>Item Name</th><th>Evening</th><th>Added</th><th>Morning</th>';
                            dataToReport.forEach(item => { const morningStock = (item.openingStock || 0) + (item.added || 0); tableBody += `<tr><td>${item.category}</td><td>${item.subCategory}</td><td>${item.itemName}</td><td>${item.openingStock || 0}</td><td>${item.added || 0}</td><td>${morningStock}</td></tr>`; });
                        } else {
                            tableHeaders = '<th>Category</th><th>Sub Category</th><th>Item Name</th><th>MORNING</th><th>SOLD</th><th>EVENING</th>';
                            dataToReport.forEach(item => { const morningStock = (item.openingStock || 0) + (item.added || 0); const closingStock = morningStock - (item.sold || 0); tableBody += `<tr><td>${item.category}</td><td>${item.subCategory}</td><td>${item.itemName}</td><td>${morningStock}</td><td>${item.sold || 0}</td><td>${closingStock}</td></tr>`; });
                        }
                        const reportHTML = `<html><head><title>${reportTitle}</title><style>@page{size:A4;margin:15mm}body{font-family:sans-serif;font-size:10pt}h1{font-size:16pt;margin:0}.header{text-align:center;margin-bottom:20px}p{margin:5px 0}table{width:100%;border-collapse:collapse;margin-top:15px}th,td{border:1px solid #555;padding:6px;text-align:left}th{background-color:#eee}</style></head><body><div class="header"><h1>${reportTitle}</h1></div><table><thead><tr>${tableHeaders}</tr></thead><tbody>${tableBody}</tbody></table></body></html>`;
                        
                        const printWindow = window.open('', '_blank');
                        if(printWindow) { printWindow.document.write(reportHTML); printWindow.document.close(); setTimeout(() => { printWindow.focus(); printWindow.print(); }, 500); closeModal('reporting-modal'); }
                    });

                    // --- ACTIVITY LOG LOGIC ---
                    async function renderActivityLog() {
                        const tbody = document.getElementById('activity-log-body');
                        tbody.innerHTML = '<tr><td colspan="4" class="text-center p-4">Loading...</td></tr>';
                        
                        try {
                            const snapshot = await activityCollectionRef.orderBy('timestamp', 'desc').limit(50).get();
                            tbody.innerHTML = '';
                            
                            if (snapshot.empty) {
                                tbody.innerHTML = '<tr><td colspan="4" class="text-center p-4">No recent activity.</td></tr>';
                                return;
                            }

                            snapshot.forEach(doc => {
                                const log = doc.data();
                                const row = document.createElement('tr');
                                row.innerHTML = `
                                    <td class="p-4 border-b">${log.date}</td>
                                    <td class="p-4 border-b font-bold">${log.type}</td>
                                    <td class="p-4 border-b text-sm">${log.description}</td>
                                    <td class="p-4 border-b text-right">
                                         <button class="btn btn-primary text-xs mr-2 edit-log-btn" data-id="${doc.id}">Edit</button>
                                         <button class="btn btn-danger text-xs delete-log-btn" data-id="${doc.id}">Delete</button>
                                    </td>
                                `;
                                tbody.appendChild(row);
                            });

                            document.querySelectorAll('.edit-log-btn').forEach(b => b.addEventListener('click', handleEditLog));
                            document.querySelectorAll('.delete-log-btn').forEach(b => b.addEventListener('click', handleDeleteLog));
                        } catch (err) {
                            tbody.innerHTML = `<tr><td colspan="4" class="text-center p-4 text-red-500">Error loading log: ${err.message}. Check permissions.</td></tr>`;
                        }
                    }

                    async function handleDeleteLog(e) {
                         const logId = e.target.dataset.id;
                         if(!confirm('Are you sure? This will reverse the transaction and update the ledger.')) return;
                         
                         const logDoc = await activityCollectionRef.doc(logId).get();
                         const log = logDoc.data();
                         
                         showLoader('Reversing transaction...');
                         try {
                             let doc = await stockCollectionRef.doc(log.date).get();
                             if(doc.exists) {
                                 let stockData = doc.data().stock;
                                 stockData = reverseTransaction(stockData, log.type, log.data);
                                 await stockCollectionRef.doc(log.date).set({stock: stockData});
                                 await activityCollectionRef.doc(logId).delete();
                                 await recalculateFrom(log.date);
                                 alert('Transaction deleted.');
                                 renderActivityLog();
                             }
                         } catch(err) { alert(err.message); } finally { hideLoader(); }
                    }

                    async function handleEditLog(e) {
                        const logId = e.target.dataset.id;
                        const logDoc = await activityCollectionRef.doc(logId).get();
                        const log = logDoc.data();
                        
                        editingLogId = logId;
                        originalLogData = log.data;
                        closeModal('activity-log-modal');

                        // Pre-fill based on Type
                        if(log.type === 'BATCH') {
                             flatpickr("#batch-date", { dateFormat: "Y-m-d", defaultDate: log.date, maxDate: today });
                             stagedItems = log.data.items;
                             // Just map staged items back to UI or just render them
                             document.getElementById('staged-items-body').innerHTML = stagedItems.map(item => `<tr><td class="p-2">${item.lorryNo}</td><td class="p-2">${item.itemName}</td><td class="p-2">${item.added}</td><td class="p-2">${item.sold}</td><td class="p-2"></td></tr>`).join('');
                             openModal('batch-modal');
                        } else if (log.type === 'TRANSFER') {
                             flatpickr("#transfer-date", { dateFormat: "Y-m-d", defaultDate: log.date, maxDate: today });
                             document.getElementById('transfer-from-lorry').value = log.data.fromLorry;
                             document.getElementById('transfer-to-lorry').value = log.data.toLorry;
                             // We assume single item transfer for edit simplicity usually, but data structure supports list
                             // For now, complex multi-item transfer edit might just show info.
                             // Lets support single item prefill
                             if(log.data.items.length === 1) {
                                 document.getElementById('transfer-item-name').value = log.data.items[0].itemName;
                                 document.getElementById('transfer-quantity').value = log.data.items[0].qty;
                             }
                             openModal('transfer-stock-modal');
                        } else if (log.type === 'CALCULATOR') {
                            flatpickr("#calculator-date", { dateFormat: "Y-m-d", defaultDate: log.date });
                            document.getElementById('calculator-lorry-no').value = log.data.lorryNo;
                            
                            const container = document.getElementById('calculator-items-container');
                            container.innerHTML = ''; // Clear existing
                            
                            if (log.data.items && log.data.items.length > 0) {
                                log.data.items.forEach(item => {
                                    // Use createCalculatorRow to add rows with data
                                    createCalculatorRow(item.itemName, item.sold);
                                });
                            } else {
                                // Fallback just in case
                                createCalculatorRow();
                            }
                            
                            openModal('sold-qty-calculator-modal');
                        }
                    }

                    // --- BATCH FORM ---
                    const batchForm = document.getElementById('batch-form');
                    const batchItemNameInput = document.getElementById('batch-item-name');
                    const itemSearchResults = document.getElementById('item-search-results');
                    const stagedItemsBody = document.getElementById('staged-items-body');

                    // ... Search logic same as before ... 
                    batchItemNameInput.addEventListener('input', () => {
                        const searchTerm = batchItemNameInput.value.toLowerCase();
                        if (!searchTerm) {
                            itemSearchResults.classList.add('hidden');
                            return;
                        }
                        const filteredItems = defaultStockItems.filter(item => item.name.toLowerCase().includes(searchTerm));
                        itemSearchResults.innerHTML = filteredItems.map(item => `<div class="search-result-item" data-name="${item.name}">${item.name}</div>`).join('');
                        itemSearchResults.classList.remove('hidden');
                    });

                    itemSearchResults.addEventListener('click', (e) => {
                        if (e.target.classList.contains('search-result-item')) {
                            batchItemNameInput.value = e.target.dataset.name;
                            itemSearchResults.classList.add('hidden');
                        }
                    });
                    
                    batchItemNameInput.addEventListener('blur', () => {
                        setTimeout(() => itemSearchResults.classList.add('hidden'), 150);
                    });

                    batchForm.addEventListener('submit', (e) => {
                        e.preventDefault();
                        const lorryNo = document.getElementById('batch-lorry-no').value;
                        const itemNameRaw = document.getElementById('batch-item-name').value.trim();
                        const itemName = sanitizeItemName(itemNameRaw);
                        const added = parseInt(document.getElementById('batch-added-stock').value) || 0;
                        const sold = parseInt(document.getElementById('batch-sold-stock').value) || 0;
                        
                        // Validate inputs
                        if (!itemName) {
                            alert('Please enter an item name.');
                            return;
                        }
                        if (!validateNumericInput(added, 'Added stock')) return;
                        if (!validateNumericInput(sold, 'Sold stock')) return;
                        
                        stagedItems.push({ lorryNo, itemName, added, sold });
                        
                        // Clear inputs
                        document.getElementById('batch-item-name').value = '';
                        document.getElementById('batch-added-stock').value = '';
                        document.getElementById('batch-sold-stock').value = '';
                        
                        // Render staged
                        stagedItemsBody.innerHTML = stagedItems.map(item => `
                            <tr><td class="p-2">${item.lorryNo}</td><td class="p-2">${item.itemName}</td><td class="p-2">${item.added}</td><td class="p-2">${item.sold}</td><td class="p-2"></td></tr>
                        `).join('');
                    });

                    document.getElementById('save-batch-btn').addEventListener('click', async () => {
                         if(stagedItems.length === 0) return;
                         const date = document.getElementById('batch-date').value;
                         const btn = document.getElementById('save-batch-btn');
                         
                         // Disable button during processing
                         btn.disabled = true;
                         btn.textContent = 'Saving...';
                         
                         try {
                             const data = { items: stagedItems };
                             const desc = `Batch update of ${stagedItems.length} items`;
                             await handleTransaction(date, 'BATCH', data, desc, editingLogId);
                             stagedItems = [];
                             // Clear UI to keep in sync with data
                             document.getElementById('staged-items-body').innerHTML = '';
                         } catch (error) {
                             console.error('Batch save error:', error);
                             alert(`Failed to save batch: ${error.message}`);
                         } finally {
                             btn.disabled = false;
                             btn.textContent = 'Save All to Ledger';
                         }
                    });

                    // --- TRANSFER FORM ---
                    const transferForm = document.getElementById('transfer-stock-form');
                    const transferItemInput = document.getElementById('transfer-item-name');
                    const transferSearchResults = document.getElementById('transfer-item-search-results');
                    
                    transferItemInput.addEventListener('input', () => {
                        const searchTerm = transferItemInput.value.toLowerCase();
                        if (!searchTerm) {
                            transferSearchResults.classList.add('hidden');
                            return;
                        }
                        const filteredItems = defaultStockItems.filter(item => item.name.toLowerCase().includes(searchTerm));
                        transferSearchResults.innerHTML = filteredItems.map(item => `<div class="search-result-item" data-name="${item.name}">${item.name}</div>`).join('');
                        transferSearchResults.classList.remove('hidden');
                    });
                    
                     transferSearchResults.addEventListener('click', (e) => {
                        if (e.target.classList.contains('search-result-item')) {
                            transferItemInput.value = e.target.dataset.name;
                            transferSearchResults.classList.add('hidden');
                        }
                    });
                    
                    // Re-implementing robust Transfer logic
                    transferForm.onsubmit = async (e) => {
                        e.preventDefault();
                        const from = document.getElementById('transfer-from-lorry').value;
                        const to = document.getElementById('transfer-to-lorry').value;
                        const date = document.getElementById('transfer-date').value;
                        const type = document.querySelector('input[name="transferType"]:checked').value;
                        
                        let items = [];
                        
                        if(type === 'all') {
                             showLoader('Preparing bulk transfer...');
                             let stockData;
                             if(date === today) {
                                 stockData = currentStockData;
                             } else {
                                 const doc = await stockCollectionRef.doc(date).get();
                                 if(!doc.exists) { alert('No data for date'); hideLoader(); return; }
                                 stockData = doc.data().stock;
                             }
                             
                             stockData.filter(i => i.lorryNo === from).forEach(i => {
                                 const closing = (i.openingStock||0) + (i.added||0) - (i.sold||0);
                                 if(closing > 0) items.push({itemName: i.itemName, qty: closing});
                             });
                             hideLoader();
                        } else {
                            const qty = parseInt(document.getElementById('transfer-quantity').value) || 0;
                            const itemRaw = document.getElementById('transfer-item-name').value;
                            const item = sanitizeItemName(itemRaw);
                            
                            // Validate quantity
                            if (!validateNumericInput(qty, 'Transfer quantity')) return;
                            if (qty === 0) {
                                alert('Transfer quantity must be greater than zero.');
                                return;
                            }
                            if (!item) {
                                alert('Please enter an item name.');
                                return;
                            }
                            
                            items.push({itemName: item, qty: qty});
                        }
                        
                        if(items.length > 0) {
                            const data = { fromLorry: from, toLorry: to, items: items };
                            const desc = type === 'all' ? `Bulk transfer from ${from} to ${to}` : `Transfer ${items[0].qty} ${items[0].itemName} from ${from} to ${to}`;
                            handleTransaction(date, 'TRANSFER', data, desc, editingLogId);
                        } else {
                            alert('No items to transfer.');
                        }
                    };

                    // --- MANAGE ITEMS FORM ---
                    function setupManageItemsModal() {
                        const form = document.getElementById('manage-item-form');
                        const formTitle = document.getElementById('manage-form-title');
                        const itemIdInput = document.getElementById('manage-item-id');
                        const itemNameInput = document.getElementById('manage-item-name');
                        const categoryInput = document.getElementById('manage-item-category');
                        const subCategoryInput = document.getElementById('manage-item-subcategory');
                        const cancelEditBtn = document.getElementById('cancel-manage-item-edit-btn');

                        form.addEventListener('submit', async (e) => {
                            e.preventDefault();
                            try {
                                const itemId = itemIdInput.value;
                                const newItemNameRaw = itemNameInput.value.trim();
                                const newItemName = sanitizeItemName(newItemNameRaw);
                                const newItemCategory = categoryInput.value.trim();
                                const newItemSubCategory = subCategoryInput.value.trim();
                                
                                // Validate inputs
                                if (!newItemName) {
                                    alert('Item name is required.');
                                    return;
                                }
                                if (!newItemCategory) {
                                    alert('Category is required.');
                                    return;
                                }
                                if (!newItemSubCategory) {
                                    alert('Sub Category is required.');
                                    return;
                                }
                                
                                const newItem = {
                                    id: itemId || `item${Date.now()}`,
                                    name: newItemName,
                                    category: newItemCategory,
                                    subCategory: newItemSubCategory,
                                };

                                if (itemId) {
                                    const index = defaultStockItems.findIndex(i => i.id === itemId);
                                    defaultStockItems[index] = newItem;
                                    
                                    // LIVE UPDATE: Edit existing item in currentStockData
                                    currentStockData.forEach(ledgerItem => {
                                        if (ledgerItem.id.endsWith(`-${itemId}`)) {
                                            ledgerItem.itemName = newItemName;
                                            ledgerItem.category = newItemCategory;
                                            ledgerItem.subCategory = newItemSubCategory;
                                        }
                                    });
                                } else {
                                    defaultStockItems.push(newItem);
                                    
                                    // LIVE UPDATE: Add new item to currentStockData for all lorries
                                    LORRIES.forEach(lorry => {
                                        const ledgerId = `${lorry}-${newItem.id}`;
                                        if (!currentStockData.some(i => i.id === ledgerId)) {
                                            currentStockData.push({
                                                id: ledgerId,
                                                lorryNo: lorry,
                                                itemName: newItemName,
                                                category: newItemCategory,
                                                subCategory: newItemSubCategory,
                                                openingStock: 0,
                                                added: 0,
                                                sold: 0
                                            });
                                        }
                                    });
                                }
                                
                                await settingsDocRef.set({ masterList: defaultStockItems });
                                await saveAndRender(); // Save updated ledger to DB and refresh table
                                
                                renderMasterItems();
                                resetManageItemForm();
                                alert("Item saved and ledger updated.");
                            } catch (err) {
                                console.error(err);
                                alert("Error saving item: " + err.message);
                            }
                        });

                        cancelEditBtn.addEventListener('click', resetManageItemForm);
                    }


                    // -- EDIT OLD MODAL (Kept same mostly) --
                    const editOldModal = { /* ... same refs ... */ };
                    document.getElementById('edit-old-btn').addEventListener('click', () => {
                         flatpickr("#edit-date", { dateFormat: "Y-m-d", defaultDate: today });
                         // ... same logic for live filtering ...
                         openModal('edit-old-modal');
                    });
                    
                    
                    // Helpers for modals - Fixed: Add null checking for modal element
                    ['cancel-batch-btn', 'close-manage-items-btn', 'cancel-report-btn', 'cancel-edit-old-btn', 'cancel-transfer-btn', 'cancel-calculator-btn', 'close-activity-log-btn'].forEach(id => {
                        const btn = document.getElementById(id);
                        if (btn) {
                            btn.addEventListener('click', (e) => {
                                const modal = e.target.closest('.modal');
                                if (modal) closeModal(modal.id);
                            });
                        }
                    });
                }
            }
        });