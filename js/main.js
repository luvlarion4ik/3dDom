const localizedEdition = document.documentElement.lang !== 'ru';
function localMessage(id, fallback, value = '') {
    return (window.dom3dMessages?.[id] ?? fallback).replace('{value}', () => value);
}

// ============================================
// Конфигурация Telegram
// ============================================
const TELEGRAM_CONFIG = {
    BOT_TOKEN: (window.DOM3D_TELEGRAM_CONFIG && window.DOM3D_TELEGRAM_CONFIG.BOT_TOKEN) || '',
    CHAT_ID: (window.DOM3D_TELEGRAM_CONFIG && window.DOM3D_TELEGRAM_CONFIG.CHAT_ID) || ''
};

function isTelegramConfigured() {
    return Boolean(
        TELEGRAM_CONFIG.BOT_TOKEN &&
        TELEGRAM_CONFIG.CHAT_ID &&
        !TELEGRAM_CONFIG.BOT_TOKEN.startsWith('YOUR_') &&
        !TELEGRAM_CONFIG.CHAT_ID.startsWith('YOUR_')
    );
}

// ============================================
// Конфигурация EmailJS (отправка заявок на почту)
// Замените на свои значения с https://www.emailjs.com/
// Если оставить YOUR_* — письма не отправляются, только Telegram
// ============================================
const EMAILJS_CONFIG = {
    PUBLIC_KEY: 'YOUR_PUBLIC_KEY',
    SERVICE_ID: 'YOUR_SERVICE_ID',
    TEMPLATE_ID: 'YOUR_TEMPLATE_ID'
};

function isEmailJSConfigured() {
    return typeof emailjs !== 'undefined' &&
        EMAILJS_CONFIG.PUBLIC_KEY &&
        !EMAILJS_CONFIG.PUBLIC_KEY.startsWith('YOUR_');
}

function sendEmailViaEmailJS(formData) {
    if (!isEmailJSConfigured()) return Promise.resolve();
    emailjs.init(EMAILJS_CONFIG.PUBLIC_KEY);
    const templateParams = {
        name: formData.name,
        phone: formData.phone,
        email: formData.email || 'Не указан',
        message: formData.message || 'Без сообщения',
        form_type: formData.formType || 'Обычная заявка',
        date: new Date().toLocaleString('ru-RU'),
        area: formData.area || '',
        floors: formData.floors || '',
        readiness: formData.readiness || ''
    };
    return emailjs.send(EMAILJS_CONFIG.SERVICE_ID, EMAILJS_CONFIG.TEMPLATE_ID, templateParams);
}

// ============================================
// Функция отправки в Telegram
// ============================================
function sendToTelegram(formData) {
    if (!isTelegramConfigured()) {
        return Promise.reject(new Error('Telegram не настроен. Укажите BOT_TOKEN и CHAT_ID в DOM3D_TELEGRAM_CONFIG.'));
    }

    // Формирование сообщения в зависимости от типа формы
    let message = `*Новая заявка с сайта Home3D*\n\n`;
    
    // Основная информация
    message += `*Имя:* ${escapeMarkdown(formData.name)}\n`;
    message += `*Телефон:* ${escapeMarkdown(formData.phone)}\n`;
    message += `*Email:* ${formData.email ? escapeMarkdown(formData.email) : 'Не указан'}\n\n`;
    
    // Дополнительные поля для индивидуального проекта
    if (formData.formType === 'Индивидуальный проект') {
        message += `*Тип заявки:* Индивидуальный проект\n`;
        
        if (formData.area) {
            message += `*Площадь дома:* ${formData.area} м²\n`;
        }
        
        if (formData.floors) {
            const floorsText = {
                '1': '1 этаж',
                '2': '2 этажа',
                '3': '3 этажа'
            };
            message += `*Этажность:* ${floorsText[formData.floors] || formData.floors}\n`;
        }
        
        if (formData.readiness) {
            const readinessText = {
                'box': 'Коробка',
                'warm': 'Теплый контур',
                'whitebox': 'WhiteBox',
                'full': 'Полная отделка'
            };
            message += `*Уровень готовности:* ${readinessText[formData.readiness] || formData.readiness}\n`;
        }

        if (formData.projectFileName) {
            message += `*Файл проекта:* ${escapeMarkdown(formData.projectFileName)}\n`;
        }
        
        message += `\n`;
    }
    
    // Сообщение от клиента
    message += `*Сообщение:*\n`;
    message += `${formData.message ? escapeMarkdown(formData.message) : 'Без сообщения'}\n`;
    
    // Дата и время
    message += `\n---\n`;
    message += `${new Date().toLocaleString('ru-RU')}`;

    // URL API Telegram
    const url = `https://api.telegram.org/bot${TELEGRAM_CONFIG.BOT_TOKEN}/sendMessage`;
    
    return fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            chat_id: TELEGRAM_CONFIG.CHAT_ID,
            text: message,
            parse_mode: 'Markdown',
            disable_web_page_preview: true
        })
    })
        .then(response => response.json())
        .then(data => {
            if (!data.ok) {
                throw new Error(data.description || 'Ошибка отправки');
            }
            return data;
        });
}

function sendFileToTelegram(file) {
    if (!isTelegramConfigured()) {
        return Promise.reject(new Error('Telegram не настроен. Укажите BOT_TOKEN и CHAT_ID в DOM3D_TELEGRAM_CONFIG.'));
    }

    const maxSizeMb = 45;
    if (file.size > maxSizeMb * 1024 * 1024) {
        return Promise.reject(new Error(`Файл слишком большой. Максимум ${maxSizeMb} МБ`));
    }

    const url = `https://api.telegram.org/bot${TELEGRAM_CONFIG.BOT_TOKEN}/sendDocument`;
    const uploadData = new FormData();
    uploadData.append('chat_id', TELEGRAM_CONFIG.CHAT_ID);
    uploadData.append('caption', `Файл проекта: ${file.name}`);
    uploadData.append('document', file, file.name);

    return fetch(url, {
        method: 'POST',
        body: uploadData
    })
        .then(response => response.json())
        .then(data => {
            if (!data.ok) {
                throw new Error(data.description || 'Ошибка загрузки файла');
            }
            return data;
        });
}

// Экранирование специальных символов для Markdown
// Экранируем только те символы, которые могут сломать форматирование
function escapeMarkdown(text) {
    if (!text) return '';
    return text.toString()
        .replace(/\_/g, '\\_')      // Подчёркивание
        .replace(/\*/g, '\\*')      // Звёздочка
        .replace(/\[/g, '\\[')      // Квадратная скобка открывающая
        .replace(/\]/g, '\\]')      // Квадратная скобка закрывающая
        .replace(/\~/g, '\\~')      // Тильда
        .replace(/\`/g, '\\`')      // Обратная кавычка
        .replace(/\#/g, '\\#');     // Решётка
    // НЕ экранируем: +, -, =, |, {, }, ., !, >, (, ) - они безопасны в обычном тексте
}

// ============================================
// Мобильное меню
// Скрипт написан вручную
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    const mobileMenuToggle = document.querySelector('.mobile-menu-toggle');
    const navMenu = document.querySelector('.nav-menu') || document.querySelector('.nav-list');

    if (mobileMenuToggle && navMenu) {
        const closeMenu = () => {
            navMenu.classList.remove('active');
            mobileMenuToggle.classList.remove('active');
            mobileMenuToggle.setAttribute('aria-expanded', 'false');
            document.body.classList.remove('menu-open');
        };

        const openMenu = () => {
            navMenu.classList.add('active');
            mobileMenuToggle.classList.add('active');
            mobileMenuToggle.setAttribute('aria-expanded', 'true');
            document.body.classList.add('menu-open');
        };

        mobileMenuToggle.setAttribute('aria-expanded', 'false');

        mobileMenuToggle.addEventListener('click', function() {
            if (navMenu.classList.contains('active')) {
                closeMenu();
            } else {
                openMenu();
            }
        });

        // Закрытие меню при клике на ссылку
        const navLinks = navMenu.querySelectorAll('a');
        navLinks.forEach(link => {
            link.addEventListener('click', function(event) {
                const href = this.getAttribute('href') || '';
                // Если на странице нет #request-form, но ссылка якорная — уводим на главную
                if (href === '#request-form' && !document.getElementById('request-form')) {
                    event.preventDefault();
                    window.location.href = 'index.html#request-form';
                    closeMenu();
                    return;
                }
                closeMenu();
            });
        });

        // Закрытие меню при клике вне его
        document.addEventListener('click', function(event) {
            if (!navMenu.contains(event.target) && !mobileMenuToggle.contains(event.target)) {
                closeMenu();
            }
        });

        // Закрытие по Escape
        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape' && navMenu.classList.contains('active')) {
                closeMenu();
            }
        });

        // При выходе из мобильного брейкпоинта меню закрываем
        window.addEventListener('resize', function() {
            if (window.innerWidth > 768 && navMenu.classList.contains('active')) {
                closeMenu();
            }
        });
    }
});

// ============================================
// Плавная прокрутка к якорям
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    const anchorLinks = document.querySelectorAll('a[href^="#"]');
    
    anchorLinks.forEach(link => {
        link.addEventListener('click', function(e) {
            const href = this.getAttribute('href');
            
            if (href !== '#' && href.length > 1) {
                const target = document.querySelector(href);
                
                if (target) {
                    e.preventDefault();
                    const offsetTop = target.offsetTop - 80; // Учитываем высоту навигации
                    
                    window.scrollTo({
                        top: offsetTop,
                        behavior: 'smooth'
                    });
                }
            }
        });
    });
});

// ============================================
// Валидация и отправка формы
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    const requestForm = document.getElementById('requestForm');
    const customProjectForm = document.getElementById('customProjectForm');

    function validatePhone(phone) {
        const phoneRegex = /^[\d\s\-\+\(\)]+$/;
        const digits = phone.replace(/\D/g, '').length;
        return phoneRegex.test(phone) && (localizedEdition ? digits >= 7 && digits <= 15 : digits >= 10);
    }

    function validateEmail(email) {
        if (!email) return true; // Email не обязателен
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    }

    function showMessage(form, message, isError = false) {
        // Удаляем предыдущие сообщения
        const existingMessage = form.querySelector('.form-message');
        if (existingMessage) {
            existingMessage.remove();
        }

        const messageDiv = document.createElement('div');
        messageDiv.className = `form-message ${isError ? 'error' : 'success'}`;
        messageDiv.setAttribute('role', isError ? 'alert' : 'status');
        messageDiv.textContent = message;
        messageDiv.style.cssText = `
            padding: 1rem;
            margin-top: 1rem;
            border-radius: 4px;
            background-color: ${isError ? '#fee' : '#efe'};
            color: ${isError ? '#c33' : '#3c3'};
            border: 1px solid ${isError ? '#fcc' : '#cfc'};
        `;
        
        form.appendChild(messageDiv);

        // Автоматически скрыть сообщение через 5 секунд
        setTimeout(() => {
            messageDiv.remove();
        }, 5000);
    }

    function handleFormSubmit(form, formName) {
        form.addEventListener('submit', function(e) {
            e.preventDefault();

            const name = form.querySelector('[name="name"]').value.trim();
            const phone = form.querySelector('[name="phone"]').value.trim();
            const email = form.querySelector('[name="email"]')?.value.trim() || '';
            const message = form.querySelector('[name="message"]')?.value.trim() || '';
            const projectFile = form.querySelector('[name="project_file"]')?.files?.[0] || null;
            const maxFileSizeMb = 45;

            // Валидация
            if (!name) {
                showMessage(form, localMessage('name', 'Пожалуйста, укажите ваше имя'), true);
                return;
            }

            if (!phone) {
                showMessage(form, localMessage('phone', 'Пожалуйста, укажите ваш телефон'), true);
                return;
            }

            if (!validatePhone(phone)) {
                showMessage(form, localMessage('invalidPhone', 'Пожалуйста, укажите корректный номер телефона'), true);
                return;
            }

            if (email && !validateEmail(email)) {
                showMessage(form, localMessage('invalidEmail', 'Пожалуйста, укажите корректный email'), true);
                return;
            }

            if (formName === 'custom' && projectFile && projectFile.size > maxFileSizeMb * 1024 * 1024) {
                showMessage(form, localMessage('fileTooLarge', 'Файл слишком большой. Максимум {value} МБ', maxFileSizeMb), true);
                return;
            }

            if (form.hasAttribute('data-local-demo')) {
                showMessage(form, localMessage('demoReady', 'Демонстрация завершена. Заявка не отправлена.'));
                return;
            }

            // Подготовка данных для отправки
            const formData = {
                name: name,
                phone: phone,
                email: email,
                message: message,
                formType: formName === 'custom' ? 'Индивидуальный проект' : 'Обычная заявка'
            };

            // Сбор дополнительных полей для формы индивидуального проекта
            if (formName === 'custom') {
                const area = form.querySelector('[name="area"]')?.value.trim() || '';
                const floors = form.querySelector('[name="floors"]')?.value.trim() || '';
                const readiness = form.querySelector('[name="readiness"]')?.value.trim() || '';
                
                if (area) formData.area = area;
                if (floors) formData.floors = floors;
                if (readiness) formData.readiness = readiness;
                if (projectFile) formData.projectFileName = projectFile.name;
            }

            // Отправка в Telegram
            const submitButton = form.querySelector('button[type="submit"]');
            const originalText = submitButton.textContent;
            submitButton.disabled = true;
            submitButton.textContent = localMessage('sending', 'Отправка...');

            sendToTelegram(formData)
                .then(() => {
                    if (formName === 'custom' && projectFile) {
                        return sendFileToTelegram(projectFile)
                            .then(() => ({ fileUploaded: true }))
                            .catch(error => ({ fileUploaded: false, error }));
                    }
                    return { fileUploaded: null };
                })
                .then(result => {
                    if (result.fileUploaded === false) {
                        showMessage(form, localMessage('uploadFailed', 'Заявка отправлена, но файл не прикрепился. Проверьте формат/размер файла или отправьте его повторно.'), true);
                    } else {
                        showMessage(form, localMessage('sent', 'Спасибо! Ваша заявка отправлена. Мы свяжемся с вами в ближайшее время.'), false);
                        form.reset();
                    }
                    // Дублирование заявки на почту через EmailJS (если настроено)
                    sendEmailViaEmailJS(formData).catch(function() {});
                    // Опционально: отправка события в аналитику
                    if (typeof gtag !== 'undefined') {
                        gtag('event', 'form_submit', {
                            'event_category': 'engagement',
                            'event_label': formName === 'custom' ? 'custom_project' : 'request'
                        });
                    }
                })
                .catch(error => {
                    console.error('Ошибка отправки в Telegram:', error);
                    if (error && error.message && error.message.includes('Telegram не настроен')) {
                        showMessage(form, localMessage('unavailable', 'Форма временно недоступна: Telegram не настроен. Свяжитесь с нами по телефону.'), true);
                    } else {
                        showMessage(form, localMessage('sendFailed', 'Ошибка отправки. Попробуйте позже или свяжитесь с нами по телефону.'), true);
                    }
                })
                .finally(() => {
                    submitButton.disabled = false;
                    submitButton.textContent = originalText;
                });
        });
        if (form.hasAttribute('data-local-demo')) {
            form.querySelector('button[type="submit"]').disabled = false;
        }
    }

    if (requestForm) {
        handleFormSubmit(requestForm, 'request');
    }

    if (customProjectForm) {
        const projectFileInput = customProjectForm.querySelector('#custom-project-file');
        const projectFileName = customProjectForm.querySelector('#custom-project-file-name');

        if (projectFileInput && projectFileName) {
            projectFileInput.addEventListener('change', function() {
                const selectedFile = projectFileInput.files?.[0];
                projectFileName.textContent = selectedFile ? localMessage('fileSelected', 'Выбран файл: {value}', selectedFile.name) : '';
            });
        }

        handleFormSubmit(customProjectForm, 'custom');
    }
});

// ============================================
// Анимация при прокрутке
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    const observerOptions = {
        threshold: 0.1,
        rootMargin: '0px 0px -50px 0px'
    };

    const observer = new IntersectionObserver(function(entries) {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.style.opacity = '1';
                entry.target.style.transform = 'translateY(0)';
            }
        });
    }, observerOptions);

    // Применяем анимацию к элементам
    const animatedElements = document.querySelectorAll('.advantage-card, .link-card, .step-item, .advantage-item-large, .level-item');
    
    animatedElements.forEach(el => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(20px)';
        el.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
        observer.observe(el);
    });
});

// ============================================
// Маска для телефона (базовая)
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    if (localizedEdition) return;
    const phoneInputs = document.querySelectorAll('input[type="tel"]');
    
    phoneInputs.forEach(input => {
        input.addEventListener('input', function(e) {
            let value = e.target.value.replace(/\D/g, '');
            
            if (value.length > 0) {
                if (value[0] === '8') {
                    value = '7' + value.substring(1);
                }
                if (value[0] !== '7' && value.length > 0) {
                    value = '7' + value;
                }
            }
            
            let formattedValue = '';
            if (value.length > 0) {
                formattedValue = '+7';
                if (value.length > 1) {
                    formattedValue += ' (' + value.substring(1, 4);
                }
                if (value.length >= 4) {
                    formattedValue += ') ' + value.substring(4, 7);
                }
                if (value.length >= 7) {
                    formattedValue += '-' + value.substring(7, 9);
                }
                if (value.length >= 9) {
                    formattedValue += '-' + value.substring(9, 11);
                }
            }
            
            e.target.value = formattedValue;
        });
    });
});

// ============================================
// Лайтбокс, кастомное видео и слайдер до/после
// ============================================
document.addEventListener('DOMContentLoaded', function() {
    initImageLightbox();
    initCustomVideoBlocks();

    function initImageLightbox() {
        const lightboxSelectors = [
            '.card-link-img',
            '.step-image',
            '.advantage-image',
            '.level-image',
            '.gallery-main-image',
            '.thumbnail-image',
            '.link-image',
            '.timeline-image',
            '.finishing-image'
        ];

        const images = Array.from(document.querySelectorAll(lightboxSelectors.join(', ')));

        if (!images.length) return;

        const lightbox = document.createElement('div');
        lightbox.className = 'image-lightbox';
        lightbox.innerHTML = `
            <button type="button" class="image-lightbox-close" aria-label="${localMessage('close', 'Закрыть')}">×</button>
            <img src="" alt="">
        `;
        document.body.appendChild(lightbox);

        const lightboxImg = lightbox.querySelector('img');
        const closeBtn = lightbox.querySelector('.image-lightbox-close');

        const closeLightbox = () => {
            lightbox.classList.remove('open');
            document.body.classList.remove('lightbox-open');
            lightboxImg.src = '';
            lightboxImg.alt = '';
        };

        images.forEach(img => {
            img.classList.add('lightbox-target');
            img.addEventListener('click', function(event) {
                const parentLink = img.closest('a');
                if (parentLink) {
                    event.preventDefault();
                }
                lightboxImg.src = img.currentSrc || img.src;
                lightboxImg.alt = img.alt || 'Изображение';
                lightbox.classList.add('open');
                document.body.classList.add('lightbox-open');
            });
        });

        closeBtn.addEventListener('click', closeLightbox);

        lightbox.addEventListener('click', function(event) {
            if (event.target === lightbox) {
                closeLightbox();
            }
        });

        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape' && lightbox.classList.contains('open')) {
                closeLightbox();
            }
        });
    }

    function initCustomVideoBlocks() {
        const videoBlocks = document.querySelectorAll('[data-video-custom]');

        videoBlocks.forEach(block => {
            const video = block.querySelector('video');
            const playButton = block.querySelector('.video-play-btn');

            if (!video || !playButton) return;

            video.addEventListener('error', function() {
                playButton.style.display = 'none';
            });

            playButton.addEventListener('click', function() {
                video.controls = true;
                block.classList.add('playing');

                const playPromise = video.play();
                if (playPromise && typeof playPromise.catch === 'function') {
                    playPromise.catch(() => {
                        block.classList.remove('playing');
                        video.controls = false;
                        playButton.style.display = 'none';
                    });
                }
            });
        });
    }

});
