/* Tema admin INAPR (R11): set data-theme di <html> sebelum paint. SALINAN ADMIN_THEME_SCRIPT di lib/admin/theme.ts (dijaga tes unit). */
(function(){var t="light";try{var s=localStorage.getItem("inapr-admin-theme");if(s==="dark"||s==="light")t=s}catch{}document.documentElement.setAttribute("data-theme",t)})()
