package com.mennica.radio;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.inject.Provides;
import java.io.IOException;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.inject.Inject;
import lombok.extern.slf4j.Slf4j;
import net.runelite.api.ChatMessageType;
import net.runelite.api.Client;
import net.runelite.client.callback.ClientThread;
import net.runelite.client.config.ConfigManager;
import net.runelite.client.plugins.Plugin;
import net.runelite.client.plugins.PluginDescriptor;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

@Slf4j
@PluginDescriptor(
    name = "Mennica Radio",
    description = "Shows MENNICA website radio announcements in the RuneLite chatbox."
)
public class MennicaRadioPlugin extends Plugin
{
    private static final long POLL_INTERVAL_SECONDS = 15L;

    @Inject private Client client;
    @Inject private ClientThread clientThread;
    @Inject private MennicaRadioConfig config;
    @Inject private OkHttpClient httpClient;
    @Inject private Gson gson;

    private ScheduledExecutorService scheduler;
    private final AtomicBoolean requestInFlight = new AtomicBoolean(false);
    private volatile long lastEventId = -1L;

    @Override
    protected void startUp()
    {
        scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread thread = new Thread(r, "mennica-radio-poller");
            thread.setDaemon(true);
            return thread;
        });
        scheduler.scheduleWithFixedDelay(this::pollIfEnabled, 3L,
            POLL_INTERVAL_SECONDS, TimeUnit.SECONDS);
    }

    @Override
    protected void shutDown()
    {
        if (scheduler != null)
        {
            scheduler.shutdownNow();
            scheduler = null;
        }
        requestInFlight.set(false);
    }

    private void pollIfEnabled()
    {
        if (!config.enabled() || requestInFlight.get())
        {
            return;
        }

        String base = config.serverUrl() == null ? "" : config.serverUrl().trim();
        while (base.endsWith("/"))
        {
            base = base.substring(0, base.length() - 1);
        }
        if (!base.startsWith("https://") || base.length() > 200)
        {
            return;
        }

        HttpUrl url = HttpUrl.parse(base + "/api/radio/plugin/events");
        if (url == null)
        {
            return;
        }
        url = url.newBuilder().addQueryParameter("after", Long.toString(lastEventId)).build();

        Request request = new Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .get()
            .build();

        if (!requestInFlight.compareAndSet(false, true))
        {
            return;
        }

        httpClient.newCall(request).enqueue(new Callback()
        {
            @Override
            public void onFailure(Call call, IOException exception)
            {
                requestInFlight.set(false);
                log.debug("MENNICA Radio request failed", exception);
            }

            @Override
            public void onResponse(Call call, Response response) throws IOException
            {
                try (Response closeable = response)
                {
                    if (!closeable.isSuccessful() || closeable.body() == null)
                    {
                        return;
                    }

                    JsonObject payload = gson.fromJson(closeable.body().charStream(), JsonObject.class);
                    if (payload == null || !payload.has("events") || !payload.get("events").isJsonArray())
                    {
                        return;
                    }

                    if (lastEventId < 0 && payload.has("cursor"))
                    {
                        lastEventId = payload.get("cursor").getAsLong();
                        return;
                    }

                    JsonArray events = payload.getAsJsonArray("events");
                    for (JsonElement element : events)
                    {
                        if (!element.isJsonObject())
                        {
                            continue;
                        }
                        JsonObject event = element.getAsJsonObject();
                        if (!event.has("id") || !event.has("message"))
                        {
                            continue;
                        }
                        long id = event.get("id").getAsLong();
                        String message = event.get("message").getAsString();
                        if (id <= lastEventId || message.trim().isEmpty() || message.length() > 160)
                        {
                            continue;
                        }

                        lastEventId = id;
                        clientThread.invoke(() -> client.addChatMessage(
                            ChatMessageType.GAMEMESSAGE, "", message, null));
                    }
                }
                catch (RuntimeException exception)
                {
                    log.debug("Invalid MENNICA Radio response", exception);
                }
                finally
                {
                    requestInFlight.set(false);
                }
            }
        });
    }

    @Provides
    MennicaRadioConfig provideConfig(ConfigManager configManager)
    {
        return configManager.getConfig(MennicaRadioConfig.class);
    }
}
