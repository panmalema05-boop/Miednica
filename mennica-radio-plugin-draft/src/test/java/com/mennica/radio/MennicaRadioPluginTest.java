package com.mennica.radio;

import net.runelite.client.RuneLite;
import net.runelite.client.externalplugins.ExternalPluginManager;

public class MennicaRadioPluginTest
{
    public static void main(String[] args) throws Exception
    {
        ExternalPluginManager.loadBuiltin(MennicaRadioPlugin.class);
        RuneLite.main(args);
    }
}
