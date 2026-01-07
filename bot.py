import telebot
from telebot import types

# 1. SETUP
TOKEN = "8432837374:AAGIdJhh5o6URMcPfxe-H95UdrIjhI2_59k"
ADMIN_ID = 57978115

bot = telebot.TeleBot(TOKEN)
user_data = {}

# 2. OPTIONS
CONCERNS = ["Acne", "Dryness", "Redness", "Aging", "Hyperpigmentation", "Dark spots", "Dullness", "Sensitivity"]
SKIN_TYPES = ["Dry", "Oily", "Combo", "Sensitive", "Unsure"]
GOALS = ["Clear acne", "Anti-aging", "Even tone", "Hydration", "Calm skin", "Healthy glow"]
BUDGETS = ["Drugstore", "Mid-range", "Premium"]

# 3. HELPER FOR BUTTONS
def make_keyboard(options):
    markup = types.ReplyKeyboardMarkup(one_time_keyboard=True, resize_keyboard=True)
    for opt in options:
        markup.add(types.KeyboardButton(opt))
    return markup

# 4. START COMMAND (must be first)
@bot.message_handler(commands=['start'])
def start(message):
    chat_id = message.chat.id
    user_data[chat_id] = {"step": 1, "answers": {}}
    bot.send_message(chat_id, "Welcome! Let's check and validate if your skincare works for you.")
    bot.send_message(chat_id, "First, what is your **Age**?")

# 5. SEND COMMAND (must be before general handler)
@bot.message_handler(commands=['send'])
def admin_send(message):
    if message.chat.id != ADMIN_ID:
        return
    
    try:
        parts = message.text.split(maxsplit=2)
        if len(parts) < 3:
            bot.reply_to(message, "Usage: /send USER_ID your message")
            return
        
        user_id = int(parts[1])
        msg = parts[2]
        
        bot.send_message(user_id, msg)
        bot.reply_to(message, f"✅ Message sent to user {user_id}")
    except ValueError:
        bot.reply_to(message, "❌ Invalid user ID")
    except Exception as e:
        bot.reply_to(message, f"❌ Error: {str(e)}")

# 6. PHOTO HANDLING
@bot.message_handler(content_types=['photo'])
def handle_photos(message):
    chat_id = message.chat.id
    if chat_id in user_data and user_data[chat_id]["step"] == 6:
        bot.forward_message(ADMIN_ID, chat_id, message.message_id)
        bot.send_message(chat_id, f"📸 Photo received! Send more or type DONE.")

# 7. TEXT MESSAGES (must be last)
@bot.message_handler(func=lambda message: True)
def handle_text(message):
    chat_id = message.chat.id
    
    if chat_id not in user_data:
        return

    step = user_data[chat_id]["step"]

    if step == 1:
        user_data[chat_id]["answers"]["age"] = message.text
        user_data[chat_id]["step"] = 2
        bot.send_message(chat_id, "What is your main skin concern?", reply_markup=make_keyboard(CONCERNS))

    elif step == 2:
        user_data[chat_id]["answers"]["concern"] = message.text
        user_data[chat_id]["step"] = 3
        bot.send_message(chat_id, "What is your skin type?", reply_markup=make_keyboard(SKIN_TYPES))

    elif step == 3:
        user_data[chat_id]["answers"]["type"] = message.text
        user_data[chat_id]["step"] = 4
        bot.send_message(chat_id, "What are your skin goals?", reply_markup=make_keyboard(GOALS))

    elif step == 4:
        user_data[chat_id]["answers"]["goals"] = message.text
        user_data[chat_id]["step"] = 5
        bot.send_message(chat_id, "What is your budget comfort?", reply_markup=make_keyboard(BUDGETS))

    elif step == 5:
        user_data[chat_id]["answers"]["budget"] = message.text
        user_data[chat_id]["step"] = 6
        bot.send_message(chat_id, "Great! Now please send me photos of your skincare products. Type DONE when finished.")

    elif step == 6 and message.text.upper() == "DONE":
        ans = user_data[chat_id]["answers"]
        summary = (f"🚀 **NEW ANALYSIS REQUEST**\n\n"
                   f"User ID: {chat_id}\n"
                   f"Age: {ans['age']}\n"
                   f"Concern: {ans['concern']}\n"
                   f"Type: {ans['type']}\n"
                   f"Goals: {ans['goals']}\n"
                   f"Budget: {ans['budget']}")
        
        bot.send_message(ADMIN_ID, summary)
        bot.send_message(chat_id, "Thank you! I've received everything. I will review your products and message you back soon!")
        del user_data[chat_id]

# 8. RUN
print("✅ Bot is running...")
bot.polling(none_stop=True)
