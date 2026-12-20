package com.mennica.radio;

import net.runelite.client.config.Config;
import net.runelite.client.config.ConfigGroup;
import net.runelite.client.config.ConfigItem;

@ConfigGroup("mennica-radio")
public interface MennicaRadioConfig extends Config
{
    @ConfigItem(
        keyName = "enabled",
        name = "Enable radio announcements",
        description = "Allow this plugin to contact the MENNICA website and display radio announcements.",
        warning = "This feature submits your IP address to a 3rd-party server not controlled or verified by RuneLite developers"
    )
    default boolean enabled()
    {
        return false;
    }

    @ConfigItem(
        keyName = "serverUrl",
        name = "MENNICA website URL",
        description = "Base HTTPS URL of the MENNICA website, without a trailing slash."
    )
    default String serverUrl()
    {
        return "";
    }
}
